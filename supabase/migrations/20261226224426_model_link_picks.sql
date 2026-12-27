-- Suggested links picked by a model from the writer's own notes (decision
-- 0056). What it picked is kept here as note ids, and nothing it wrote.

-- When this row was made. A note brought back from a delete keeps the dates it
-- had, so this is what says it is new again, and to be asked about.
alter table public.notes add column arrived_at timestamptz not null default now();

-- When a model was last asked about a note: a hash of the text it was given,
-- and the newest change to any note it had seen.
create table public.link_asks (
  note_id uuid primary key,
  workspace_id uuid not null,
  words_hash text not null,
  seen_at timestamptz not null,
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index link_asks_workspace_id_idx on public.link_asks (workspace_id);
create index link_asks_note_id_workspace_id_idx on public.link_asks (note_id, workspace_id);

alter table public.link_asks enable row level security;
revoke all on public.link_asks from anon, authenticated;
grant select, insert, update on public.link_asks to authenticated;

create policy "members read their workspace's asked notes"
  on public.link_asks for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add their workspace's asked notes"
  on public.link_asks for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's asked notes"
  on public.link_asks for update
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  )
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- The notes it picked for a note, the closest first. A pick shows on both notes.
create table public.link_picks (
  note_id uuid not null,
  picked_id uuid not null,
  workspace_id uuid not null,
  rank smallint not null,
  -- The newest change to any note the ask had seen.
  seen_at timestamptz not null,
  primary key (note_id, picked_id),
  constraint link_picks_two_notes check (note_id <> picked_id),
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade,
  foreign key (picked_id, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index link_picks_workspace_id_idx on public.link_picks (workspace_id);
create index link_picks_note_id_workspace_id_idx on public.link_picks (note_id, workspace_id);
create index link_picks_picked_id_workspace_id_idx on public.link_picks (picked_id, workspace_id);

alter table public.link_picks enable row level security;
revoke all on public.link_picks from anon, authenticated;
grant select, insert, delete on public.link_picks to authenticated;

create policy "members read their workspace's picked links"
  on public.link_picks for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add their workspace's picked links"
  on public.link_picks for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members remove their workspace's picked links"
  on public.link_picks for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- How many times a workspace has asked on its latest day of asking. Read only:
-- the count goes up through take_link_ask alone.
create table public.link_ask_days (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  day date not null,
  asks integer not null
);

alter table public.link_ask_days enable row level security;
revoke all on public.link_ask_days from anon, authenticated;
grant select on public.link_ask_days to authenticated;

create policy "members read their workspace's count of asks"
  on public.link_ask_days for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- The helpers below sit in a schema the API does not expose, so only the
-- functions here reach them.
create schema link_suggestions;
revoke all on schema link_suggestions from public, anon;
grant usage on schema link_suggestions to authenticated;

-- Never offered on a note: itself, one already linked, one dismissed there, its source, or what came from it.
create function link_suggestions.passed_over(note uuid)
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select note
  union select case when l.note_a = note then l.note_b else l.note_a end
    from public.note_links l where l.note_a = note or l.note_b = note
  union select d.dismissed_id from public.link_dismissals d where d.note_id = note
  union select n.source_id from public.notes n where n.id = note and n.source_id is not null
  union select n.id from public.notes n where n.source_id = note;
$$;

revoke execute on function link_suggestions.passed_over(uuid) from public, anon;
grant execute on function link_suggestions.passed_over(uuid) to authenticated;

-- Runs as its owner because no one may write the count themselves. It checks
-- the caller belongs to the workspace, and does nothing but add one.
create function link_suggestions.take_ask(workspace uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  most constant integer := 100;
begin
  if not exists (
    select 1 from public.workspace_members m where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    return false;
  end if;

  insert into public.link_ask_days as d (workspace_id, day, asks)
  values (workspace, (now() at time zone 'utc')::date, 1)
  on conflict (workspace_id) do update
    set asks = case when d.day = excluded.day then d.asks + 1 else 1 end, day = excluded.day
    where d.day <> excluded.day or d.asks < most;
  return found;
end;
$$;

revoke execute on function link_suggestions.take_ask(uuid) from public, anon;
grant execute on function link_suggestions.take_ask(uuid) to authenticated;

-- Counts one paid ask about a note, or says no: a workspace has 100 a day.
create function public.take_link_ask(p_note uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select coalesce((select link_suggestions.take_ask(n.workspace_id) from public.notes n where n.id = p_note), false);
$$;

revoke execute on function public.take_link_ask(uuid) from public, anon;
grant execute on function public.take_link_ask(uuid) to authenticated;

-- The note asked about and the notes a model may pick from: the ones changed
-- since a time, or all of them, up to a limit, the latest changed kept. A
-- source holds no idea of its own, so it is left out. Only the start of each
-- text is sent, so only that is read.
create function public.link_candidates(p_note uuid, p_since timestamptz default null, p_limit integer default 2000)
returns table (
  id uuid, title text, body text, source text, source_path text, scaffold text,
  kind text, created_at timestamptz, passed_over boolean, seen_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select n.id, n.title, left(n.body, case when n.id = p_note then 12000 else 1500 end), n.source, n.source_path,
    n.scaffold, n.kind, n.created_at, n.id in (select link_suggestions.passed_over(p_note)),
    max(greatest(n.updated_at, n.arrived_at)) over ()
  from public.notes n
  where n.workspace_id = (select me.workspace_id from public.notes me where me.id = p_note)
    and (n.id = p_note or (n.kind is distinct from 'source' and (p_since is null or greatest(n.updated_at, n.arrived_at) > p_since)))
  order by n.id = p_note desc, greatest(n.updated_at, n.arrived_at) desc, n.id
  limit least(greatest(p_limit, 0), 5000);
$$;

revoke execute on function public.link_candidates(uuid, timestamptz, integer) from public, anon;
grant execute on function public.link_candidates(uuid, timestamptz, integer) to authenticated;

-- The picks to show on a note: its own, then the notes it was picked for.
create function public.kept_link_picks(p_note uuid)
returns table (
  id uuid, title text, body text, cut boolean, kind text, in_inbox boolean,
  source text, source_path text, scaffold text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select n.id, n.title, left(n.body, 20000), char_length(n.body) > 20000, n.kind, n.in_inbox,
    n.source, n.source_path, n.scaffold
  from (
    select p.picked_id as id, false as other_way, p.rank, p.seen_at from public.link_picks p where p.note_id = p_note
    union all
    select p.note_id, true, p.rank, p.seen_at from public.link_picks p
    where p.picked_id = p_note
      and not exists (select 1 from public.link_picks own where own.note_id = p_note and own.picked_id = p.note_id)
  ) as pick
  join public.notes n on n.id = pick.id
  where n.id not in (select link_suggestions.passed_over(p_note))
  order by pick.other_way, pick.rank, pick.seen_at desc, n.id
  limit 12;
$$;

revoke execute on function public.kept_link_picks(uuid) from public, anon;
grant execute on function public.kept_link_picks(uuid) to authenticated;

-- Keeps what an ask picked, in order, in place of what was picked before from
-- the notes it was asked about: p_among, or all of them.
create function public.save_link_picks(
  p_note uuid, p_hash text, p_seen_at timestamptz, p_picks uuid[], p_among uuid[] default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  me record;
begin
  select n.workspace_id, n.updated_at into me from public.notes n where n.id = p_note;
  -- Deleted while the model was thinking.
  if not found then
    return;
  end if;

  delete from public.link_picks p
  where p.note_id = p_note and (p_among is null or p.picked_id = any (p_among));

  -- The other way round, only where either note has changed since it was picked.
  delete from public.link_picks p
  using public.notes n
  where p.picked_id = p_note and n.id = p.note_id
    and p.seen_at < greatest(n.updated_at, me.updated_at)
    and (p_among is null or p.note_id = any (p_among));

  insert into public.link_picks (note_id, picked_id, workspace_id, rank, seen_at)
  select p_note, n.id, me.workspace_id, min(pick.rank), p_seen_at
  from unnest(p_picks) with ordinality as pick (id, rank)
  join public.notes n on n.id = pick.id and n.workspace_id = me.workspace_id
  where n.id <> p_note
  group by n.id
  on conflict do nothing;

  insert into public.link_asks (note_id, workspace_id, words_hash, seen_at)
  values (p_note, me.workspace_id, p_hash, p_seen_at)
  on conflict (note_id) do update set words_hash = excluded.words_hash, seen_at = excluded.seen_at;
end;
$$;

revoke execute on function public.save_link_picks(uuid, text, timestamptz, uuid[], uuid[]) from public, anon;
grant execute on function public.save_link_picks(uuid, text, timestamptz, uuid[], uuid[]) to authenticated;

-- What is offered when no model has answered. As in
-- 20261226202328_suggested_links.sql, with a higher bar: a rare tag shared, a
-- note both are linked to, or two different things together. A common tag, or
-- a few ordinary words, only repeats a search.
create or replace function public.suggest_links(p_note uuid, p_limit integer default 12)
returns table (
  id uuid, title text, body text, cut boolean, kind text, in_inbox boolean,
  source text, source_path text, scaffold text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as materialized (
    select n.id, n.workspace_id, n.source_id, n.source, n.search
    from public.notes n
    where n.id = p_note
  ),
  size as materialized (
    select count(*)::float8 + 1 as notes
    from public.notes n
    where n.workspace_id = (select me.workspace_id from me)
  ),
  near as materialized (
    select case when l.note_a = p_note then l.note_b else l.note_a end as id
    from public.note_links l
    where l.note_a = p_note or l.note_b = p_note
  ),
  my_tags as materialized (
    select t.tag_id, count(*)::float8 as uses
    from public.note_tags t
    where t.tag_id in (select mine.tag_id from public.note_tags mine where mine.note_id = p_note)
    group by t.tag_id
  ),
  by_tag as (
    select t.note_id as id,
      sum(2 * power(ln(size.notes / my_tags.uses) / ln(size.notes), 2)) as score,
      -- A rare tag is enough by itself. A common one only counts beside something else, and one on over a fifth of the notes not at all.
      bool_or(my_tags.uses <= greatest(3, size.notes / 50)) as enough,
      bool_or(my_tags.uses <= greatest(5, size.notes / 5)) as counts
    from my_tags
    join public.note_tags t on t.tag_id = my_tags.tag_id
    cross join size
    group by t.note_id
  ),
  -- Two links away, each way there counting for less the more the note between is linked to.
  hops as (
    select near.id as through, case when l.note_a = near.id then l.note_b else l.note_a end as id,
      count(*) over (partition by near.id)::float8 as links
    from near
    join public.note_links l on l.note_a = near.id or l.note_b = near.id
  ),
  by_link as (
    select hops.id, sum(1 / ln(1 + greatest(hops.links, 2))) as score
    from hops
    group by hops.id
  ),
  -- The note's own words. Its tags and its source are written out in a vault
  -- file's text too, and those have counted already.
  my_words as materialized (
    select word.lexeme
    from me
    cross join lateral unnest(me.search) as word
    where word.lexeme ~ '^[[:alpha:]]{3,}$'
      and word.lexeme not in (
        select said.lexeme
        from unnest(to_tsvector('english'::regconfig, coalesce(me.source, '') || ' ' || coalesce((
          select string_agg(tags.name, ' ')
          from my_tags
          join public.tags on tags.id = my_tags.tag_id
        ), ''))) as said
      )
  ),
  shared as materialized (
    select n.id, word.lexeme, length(n.search) as words
    from public.notes n
    cross join lateral unnest(n.search) as word
    where n.workspace_id = (select me.workspace_id from me)
      and word.lexeme in (select my_words.lexeme from my_words)
  ),
  uncommon as (
    select shared.lexeme, count(*)::float8 as uses
    from shared
    cross join size
    group by shared.lexeme, size.notes
    having count(*) between 2 and greatest(3, size.notes / 12)
  ),
  by_word as (
    select shared.id,
      -- A long note shares more words by chance, and no number of words outweighs a rare tag for long.
      least(2, 3 * sum(power(ln(size.notes / uncommon.uses) / ln(size.notes), 2)) / ln(20 + max(shared.words))) as score,
      count(*) >= 2 as counts
    from shared
    join uncommon on uncommon.lexeme = shared.lexeme
    cross join size
    group by shared.id
  ),
  ranked as (
    select found.id, sum(found.score) as score
    from (
      select by_tag.id, by_tag.score, by_tag.enough, by_tag.counts from by_tag
      union all select by_link.id, by_link.score, true, true from by_link
      union all select by_word.id, by_word.score, false, by_word.counts from by_word
    ) as found
    where found.id not in (select link_suggestions.passed_over(p_note))
    group by found.id
    having bool_or(found.enough) or count(*) filter (where found.counts) >= 2
  )
  select n.id, n.title, left(n.body, 20000), char_length(n.body) > 20000, n.kind, n.in_inbox,
    n.source, n.source_path, n.scaffold
  from ranked
  join public.notes n on n.id = ranked.id
  order by ranked.score desc, n.created_at desc, n.id
  limit least(greatest(p_limit, 0), 50);
$$;
