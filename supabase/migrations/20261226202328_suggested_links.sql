-- Links Hone suggests (decision 0056): the writer's own notes, found for the
-- note they are reading. The writer adds or dismisses each one.

-- A note the writer said does not belong with another. It holds one way: the
-- dismissed note may still be offered elsewhere, and this one on its page.
create table public.link_dismissals (
  note_id uuid not null,
  dismissed_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (note_id, dismissed_id),
  constraint link_dismissals_two_notes check (note_id <> dismissed_id),
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade,
  foreign key (dismissed_id, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index link_dismissals_workspace_id_idx on public.link_dismissals (workspace_id);
create index link_dismissals_note_id_workspace_id_idx on public.link_dismissals (note_id, workspace_id);
create index link_dismissals_dismissed_id_workspace_id_idx on public.link_dismissals (dismissed_id, workspace_id);

alter table public.link_dismissals enable row level security;

revoke all on public.link_dismissals from anon, authenticated;
grant select, insert, delete on public.link_dismissals to authenticated;

create policy "members read their workspace's dismissed links"
  on public.link_dismissals for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members dismiss links in their workspace"
  on public.link_dismissals for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members take back a dismissed link in their workspace"
  on public.link_dismissals for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- The notes most likely to belong with a note, the likeliest first. Three
-- things count: a tag both carry, a note both are linked to, and uncommon
-- words both use. Each counts for more the rarer it is in the workspace, so a
-- tag on half the notes says little. Only the writer's own rows come back,
-- and nothing about why.
create function public.suggest_links(p_note uuid, p_limit integer default 12)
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
  -- Never the note itself, one already linked, one dismissed here, its source, or what came from it.
  passed_over as materialized (
    select p_note as id
    union select near.id from near
    union select d.dismissed_id from public.link_dismissals d where d.note_id = p_note
    union select me.source_id from me where me.source_id is not null
    union select n.id from public.notes n where n.source_id = p_note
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
      -- A tag on more than a fifth of the notes, and on more than five, is too common to suggest a link by itself.
      bool_or(my_tags.uses <= greatest(5, size.notes / 5)) as enough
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
      count(*) >= 2 as enough
    from shared
    join uncommon on uncommon.lexeme = shared.lexeme
    cross join size
    group by shared.id
  ),
  ranked as (
    select found.id, sum(found.score) as score
    from (
      select by_tag.id, by_tag.score, by_tag.enough from by_tag
      union all select by_link.id, by_link.score, true from by_link
      union all select by_word.id, by_word.score, by_word.enough from by_word
    ) as found
    where found.id not in (select passed_over.id from passed_over)
    group by found.id
    having bool_or(found.enough)
  )
  select n.id, n.title, left(n.body, 20000), char_length(n.body) > 20000, n.kind, n.in_inbox,
    n.source, n.source_path, n.scaffold
  from ranked
  join public.notes n on n.id = ranked.id
  order by ranked.score desc, n.created_at desc, n.id
  limit least(greatest(p_limit, 0), 50);
$$;

revoke execute on function public.suggest_links(uuid, integer) from public, anon;
grant execute on function public.suggest_links(uuid, integer) to authenticated;

-- As in 20261226160000_written_day.sql, keeping what was dismissed through a delete and its undo.
create or replace function public.delete_note(note uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  snapshot jsonb;
begin
  select jsonb_build_object(
    'note', jsonb_build_object(
      'id', n.id, 'workspace_id', n.workspace_id, 'title', n.title, 'body', n.body,
      'source', n.source, 'source_page', n.source_page, 'kind', n.kind, 'in_inbox', n.in_inbox,
      'source_path', n.source_path, 'frontmatter', n.frontmatter,
      'source_type', n.source_type, 'source_id', n.source_id, 'sorted_at', n.sorted_at,
      'scaffold', n.scaffold,
      'created_at', n.created_at, 'updated_at', n.updated_at
    ),
    'tags', coalesce((
      select jsonb_agg(jsonb_build_object('tag_id', t.tag_id, 'created_at', t.created_at))
      from public.note_tags t where t.note_id = n.id
    ), '[]'::jsonb),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('note_a', l.note_a, 'note_b', l.note_b, 'created_at', l.created_at, 'imported', l.imported))
      from public.note_links l where l.note_a = n.id or l.note_b = n.id
    ), '[]'::jsonb),
    'sourced', coalesce((
      select jsonb_agg(s.id) from public.notes s where s.source_id = n.id
    ), '[]'::jsonb),
    'images', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'storage_path', i.storage_path, 'content_type', i.content_type,
        'byte_size', i.byte_size, 'width', i.width, 'height', i.height, 'created_at', i.created_at
      ))
      from public.note_images i where i.note_id = n.id
    ), '[]'::jsonb),
    'pieces', coalesce((
      select jsonb_agg(jsonb_build_object('piece_id', p.piece_id, 'created_at', p.created_at))
      from public.piece_notes p where p.note_id = n.id
    ), '[]'::jsonb),
    'cards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'piece_id', c.piece_id, 'x', c.x, 'y', c.y, 'created_at', c.created_at
      ))
      from public.board_cards c where c.note_id = n.id
    ), '[]'::jsonb),
    'arrows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'piece_id', a.piece_id, 'from_card', a.from_card, 'to_card', a.to_card,
        'created_at', a.created_at
      ))
      from public.board_arrows a
      where a.from_card in (select c.id from public.board_cards c where c.note_id = n.id)
         or a.to_card in (select c.id from public.board_cards c where c.note_id = n.id)
    ), '[]'::jsonb),
    'paragraphs', coalesce((
      select jsonb_agg(pp.id) from public.piece_paragraphs pp where pp.note_id = n.id
    ), '[]'::jsonb),
    -- Where it sits on the graph.
    'place', coalesce((
      select jsonb_agg(jsonb_build_object('x', m.x, 'y', m.y, 'created_at', m.created_at))
      from public.map_places m where m.note_id = n.id
    ), '[]'::jsonb),
    -- What was dismissed on it, and where it was dismissed itself.
    'dismissed', coalesce((
      select jsonb_agg(jsonb_build_object('note_id', d.note_id, 'dismissed_id', d.dismissed_id, 'created_at', d.created_at))
      from public.link_dismissals d where d.note_id = n.id or d.dismissed_id = n.id
    ), '[]'::jsonb)
  )
  into snapshot
  from public.notes n
  where n.id = note;

  if snapshot is null then
    raise exception 'No such note.' using errcode = 'P0002';
  end if;

  delete from public.notes n where n.id = note;
  return snapshot;
end;
$$;

create or replace function public.restore_note(snapshot jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- Each essay the note was in, with its date as it stands before the note goes back.
  dates jsonb;
  n jsonb := snapshot -> 'note';
  note uuid := (n ->> 'id')::uuid;
  workspace uuid := (n ->> 'workspace_id')::uuid;
begin
  if note is null or workspace is null then
    raise exception 'Nothing to restore.' using errcode = '22023';
  end if;
  if exists (select 1 from public.notes x where x.id = note) then
    return;
  end if;

  insert into public.notes (
    id, workspace_id, title, body, source, source_page, kind, in_inbox, source_path, frontmatter,
    source_type, source_id, sorted_at, scaffold, source_read_at, created_at, updated_at
  )
  values (
    note, workspace, n ->> 'title', n ->> 'body', n ->> 'source', n ->> 'source_page', n ->> 'kind',
    (n ->> 'in_inbox')::boolean, n ->> 'source_path', n ->> 'frontmatter',
    n ->> 'source_type',
    (select s.id from public.notes s where s.id = (n ->> 'source_id')::uuid and s.workspace_id = workspace),
    (n ->> 'sorted_at')::timestamptz,
    n ->> 'scaffold',
    -- It comes back as it was, a source taken off by hand included: its text is not read for one again.
    case when n ->> 'source_path' is not null then now() end,
    (n ->> 'created_at')::timestamptz, (n ->> 'updated_at')::timestamptz
  );

  -- The notes that came from it say so again, unless they have been given another source since.
  update public.notes s set source_id = note
  where s.workspace_id = workspace and s.source_id is null
    and s.id in (select (value #>> '{}')::uuid from jsonb_array_elements(coalesce(snapshot -> 'sourced', '[]'::jsonb)));

  insert into public.note_tags (note_id, tag_id, workspace_id, created_at)
  select note, t.tag_id, workspace, t.created_at
  from jsonb_to_recordset(snapshot -> 'tags') as t (tag_id uuid, created_at timestamptz)
  where exists (select 1 from public.tags g where g.id = t.tag_id and g.workspace_id = workspace);

  insert into public.note_links (note_a, note_b, workspace_id, created_at, imported)
  select l.note_a, l.note_b, workspace, l.created_at, coalesce(l.imported, false)
  from jsonb_to_recordset(snapshot -> 'links') as l (note_a uuid, note_b uuid, created_at timestamptz, imported boolean)
  where (l.note_a = note or l.note_b = note)
    and exists (
      select 1 from public.notes o
      where o.id = case when l.note_a = note then l.note_b else l.note_a end and o.workspace_id = workspace
    );

  insert into public.link_dismissals (note_id, dismissed_id, workspace_id, created_at)
  select d.note_id, d.dismissed_id, workspace, d.created_at
  from jsonb_to_recordset(coalesce(snapshot -> 'dismissed', '[]'::jsonb)) as d (note_id uuid, dismissed_id uuid, created_at timestamptz)
  where (d.note_id = note or d.dismissed_id = note)
    and exists (
      select 1 from public.notes o
      where o.id = case when d.note_id = note then d.dismissed_id else d.note_id end and o.workspace_id = workspace
    );

  insert into public.note_images (id, workspace_id, note_id, storage_path, content_type, byte_size, width, height, created_at)
  select i.id, workspace, note, i.storage_path, i.content_type, i.byte_size, i.width, i.height, i.created_at
  from jsonb_to_recordset(snapshot -> 'images') as i (
    id uuid, storage_path text, content_type text, byte_size integer, width integer, height integer,
    created_at timestamptz
  );

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'updated_at', x.updated_at)), '[]'::jsonb) into dates
  from public.pieces x
  where x.workspace_id = workspace
    and x.id in (select p.piece_id from jsonb_to_recordset(snapshot -> 'pieces') as p (piece_id uuid));

  insert into public.piece_notes (piece_id, note_id, workspace_id, created_at)
  select p.piece_id, note, workspace, p.created_at
  from jsonb_to_recordset(snapshot -> 'pieces') as p (piece_id uuid, created_at timestamptz)
  where exists (select 1 from public.pieces x where x.id = p.piece_id and x.workspace_id = workspace);

  insert into public.board_cards (id, piece_id, workspace_id, note_id, x, y, created_at)
  select c.id, c.piece_id, workspace, note, c.x, c.y, c.created_at
  from jsonb_to_recordset(snapshot -> 'cards') as c (
    id uuid, piece_id uuid, x double precision, y double precision, created_at timestamptz
  )
  where exists (select 1 from public.piece_notes p where p.piece_id = c.piece_id and p.note_id = note);

  insert into public.board_arrows (id, piece_id, workspace_id, from_card, to_card, created_at)
  select a.id, a.piece_id, workspace, a.from_card, a.to_card, a.created_at
  from jsonb_to_recordset(snapshot -> 'arrows') as a (
    id uuid, piece_id uuid, from_card uuid, to_card uuid, created_at timestamptz
  )
  where exists (select 1 from public.board_cards c where c.id = a.from_card)
    and exists (select 1 from public.board_cards c where c.id = a.to_card);

  -- Back where it sat on the graph.
  insert into public.map_places (workspace_id, note_id, x, y, created_at)
  select workspace, note, m.x, m.y, m.created_at
  from jsonb_to_recordset(coalesce(snapshot -> 'place', '[]'::jsonb)) as m (x real, y real, created_at timestamptz)
  on conflict do nothing;

  -- A paragraph written under the note kept its words when the note went;
  -- it goes back under the note, unless it has been put under another since.
  perform note_restore.retie_paragraphs(
    note,
    array(select (value #>> '{}')::uuid from jsonb_array_elements(snapshot -> 'paragraphs'))
  );

  -- Deleting the note did not move its essays up the list, so taking the
  -- delete back does not either: each keeps the date it had.
  update public.pieces x set updated_at = d.updated_at
  from jsonb_to_recordset(dates) as d (id uuid, updated_at timestamptz)
  where x.id = d.id;
end;
$$;
