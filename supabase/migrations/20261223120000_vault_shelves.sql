-- The import matches the writer's vault (decision 0039). Sources and atomic
-- essays are notes of their own kind. A vault's tag files and templates are not
-- notes: they are kept in vault_texts, only so an export gives them back.

alter table public.notes
  drop constraint notes_kind_check,
  add constraint notes_kind_check check (
    kind in ('idea', 'question', 'quote', 'story', 'experiment', 'atomic_essay', 'source')
  ),
  -- What a source is; null when its folder does not say.
  add column source_type text check (source_type in ('article', 'book', 'course', 'podcast', 'video')),
  -- The source this note came from, when it is one of the workspace's own.
  add column source_id uuid,
  -- When the vault's folders gave this note its kind. An imported note without it waits for the re-sort.
  add column sorted_at timestamptz,
  add constraint notes_source_type_on_sources check (source_type is null or kind = 'source'),
  add constraint notes_source_id_not_itself check (source_id <> id),
  add constraint notes_source_id_workspace_id_fkey foreign key (source_id, workspace_id)
    references public.notes (id, workspace_id) on delete set null (source_id);

create index notes_source_id_workspace_id_idx on public.notes (source_id, workspace_id);

grant update (source_type, source_id, sorted_at) on public.notes to authenticated;

-- A note's source is text the writer types. Whenever that text changes, the
-- note points at the source of that title, or at none.
create function private.match_note_source()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.source_id := (
    select s.id from public.notes s
    where s.workspace_id = new.workspace_id
      and s.kind = 'source'
      and s.id <> new.id
      and lower(btrim(s.title)) = lower(btrim(new.source))
    order by s.created_at, s.id
    limit 1
  );
  return new;
end;
$$;

-- Not when the same update names the source itself, as the re-sort does.
create trigger notes_match_source
  before update of source on public.notes
  for each row
  when (new.source is distinct from old.source and new.source_id is not distinct from old.source_id)
  execute function private.match_note_source();

create table public.vault_texts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_path text not null check (char_length(source_path) between 1 and 1000),
  shelf text not null check (shelf in ('tag', 'template')),
  title text not null check (char_length(title) <= 300),
  body text not null default '' check (char_length(body) <= 500000),
  frontmatter text check (char_length(frontmatter) <= 500000),
  -- The tag a tag file became.
  tag_id uuid,
  created_at timestamptz not null default now(),
  unique (workspace_id, source_path),
  foreign key (tag_id, workspace_id) references public.tags (id, workspace_id) on delete set null (tag_id)
);

create index vault_texts_tag_id_workspace_id_idx on public.vault_texts (tag_id, workspace_id);

alter table public.vault_texts enable row level security;

revoke all on public.vault_texts from anon, authenticated;
grant select, insert, delete on public.vault_texts to authenticated;

create policy "members read their workspace's vault texts"
  on public.vault_texts for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add vault texts to their workspace"
  on public.vault_texts for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members delete their workspace's vault texts"
  on public.vault_texts for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- As in 20261221130000_note_source_page.sql, with the inbox, a source's type and when it was sorted.
create or replace function public.import_vault_notes(p_workspace_id uuid, p_notes jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  notes_added integer;
  tags_added integer;
begin
  -- A tag of the same name, in any case, is the same tag.
  insert into public.tags (workspace_id, name)
  select distinct on (lower(btrim(tag.name))) p_workspace_id, btrim(tag.name)
  from jsonb_array_elements(p_notes) with ordinality note(value, note_at)
  cross join jsonb_array_elements_text(note.value -> 'tags') with ordinality tag(name, tag_at)
  -- A note that is already here keeps its tags, so its tags are not needed.
  where not exists (
    select 1 from public.notes
    where notes.workspace_id = p_workspace_id and notes.source_path = note.value ->> 'path'
  )
  -- The first spelling met, in the order the notes were sent, names the tag.
  order by lower(btrim(tag.name)), note.note_at, tag.tag_at
  on conflict (workspace_id, (lower(name))) do nothing;
  get diagnostics tags_added = row_count;

  with added as (
    insert into public.notes (workspace_id, title, body, kind, in_inbox, source_path, frontmatter, source, source_page, source_type, sorted_at)
    select
      p_workspace_id,
      note ->> 'title',
      coalesce(note ->> 'body', ''),
      note ->> 'kind',
      coalesce((note ->> 'inInbox')::boolean, false),
      note ->> 'path',
      note ->> 'frontmatter',
      note ->> 'source',
      note ->> 'page',
      note ->> 'sourceType',
      -- A page loaded before vaults were sorted does not say, so its notes wait for the re-sort.
      case when note ? 'inInbox' then now() end
    from jsonb_array_elements(p_notes) note
    where not exists (
      select 1 from public.vault_texts x where x.workspace_id = p_workspace_id and x.source_path = note ->> 'path'
    )
    on conflict (workspace_id, source_path) do nothing
    returning id, source_path
  ),
  tagged as (
    insert into public.note_tags (note_id, tag_id, workspace_id)
    select distinct added.id, tags.id, p_workspace_id
    from added
    join jsonb_array_elements(p_notes) note on note ->> 'path' = added.source_path
    cross join jsonb_array_elements_text(note -> 'tags') tag(name)
    join public.tags on tags.workspace_id = p_workspace_id and lower(tags.name) = lower(btrim(tag.name))
    returning 1
  )
  select count(*) into notes_added from added;

  return jsonb_build_object('notes', notes_added, 'tags', tags_added);
end;
$$;

-- As in 20261221130000_note_source_page.sql, with a source's type and the ties to and from sources.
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
      'created_at', n.created_at, 'updated_at', n.updated_at
    ),
    'tags', coalesce((
      select jsonb_agg(jsonb_build_object('tag_id', t.tag_id, 'created_at', t.created_at))
      from public.note_tags t where t.note_id = n.id
    ), '[]'::jsonb),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('note_a', l.note_a, 'note_b', l.note_b, 'created_at', l.created_at))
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

-- With the page. Otherwise as in
-- 20261217170153_restore_paragraphs_without_column_grant.sql. A snapshot
-- taken before the page existed restores with none.
create or replace function public.restore_note(snapshot jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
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
    source_type, source_id, sorted_at, created_at, updated_at
  )
  values (
    note, workspace, n ->> 'title', n ->> 'body', n ->> 'source', n ->> 'source_page', n ->> 'kind',
    (n ->> 'in_inbox')::boolean, n ->> 'source_path', n ->> 'frontmatter',
    n ->> 'source_type',
    (select s.id from public.notes s where s.id = (n ->> 'source_id')::uuid and s.workspace_id = workspace),
    (n ->> 'sorted_at')::timestamptz,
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

  insert into public.note_links (note_a, note_b, workspace_id, created_at)
  select l.note_a, l.note_b, workspace, l.created_at
  from jsonb_to_recordset(snapshot -> 'links') as l (note_a uuid, note_b uuid, created_at timestamptz)
  where (l.note_a = note or l.note_b = note)
    and exists (
      select 1 from public.notes o
      where o.id = case when l.note_a = note then l.note_b else l.note_a end and o.workspace_id = workspace
    );

  insert into public.note_images (id, workspace_id, note_id, storage_path, content_type, byte_size, width, height, created_at)
  select i.id, workspace, note, i.storage_path, i.content_type, i.byte_size, i.width, i.height, i.created_at
  from jsonb_to_recordset(snapshot -> 'images') as i (
    id uuid, storage_path text, content_type text, byte_size integer, width integer, height integer,
    created_at timestamptz
  );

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

  -- A paragraph written under the note kept its words when the note went;
  -- it goes back under the note, unless it has been put under another since.
  perform note_restore.retie_paragraphs(
    note,
    array(select (value #>> '{}')::uuid from jsonb_array_elements(snapshot -> 'paragraphs'))
  );
end;
$$;

-- Keeps a batch of tag files and templates, and makes each tag file's tag. A
-- path already here, as a note or a text, is left alone.
create function public.import_vault_texts(p_workspace_id uuid, p_texts jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  texts_added integer;
  tags_added integer;
begin
  insert into public.tags (workspace_id, name)
  select distinct on (lower(btrim(item.value ->> 'tag'))) p_workspace_id, btrim(item.value ->> 'tag')
  from jsonb_array_elements(p_texts) with ordinality item(value, at)
  where item.value ->> 'tag' is not null
  order by lower(btrim(item.value ->> 'tag')), item.at
  on conflict (workspace_id, (lower(name))) do nothing;
  get diagnostics tags_added = row_count;

  insert into public.vault_texts (workspace_id, source_path, shelf, title, body, frontmatter, tag_id)
  select p_workspace_id, item ->> 'path', item ->> 'shelf', item ->> 'title', coalesce(item ->> 'body', ''),
    item ->> 'frontmatter', t.id
  from jsonb_array_elements(p_texts) item
  left join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(item ->> 'tag'))
  where not exists (
    select 1 from public.notes n where n.workspace_id = p_workspace_id and n.source_path = item ->> 'path'
  )
  on conflict (workspace_id, source_path) do nothing;
  get diagnostics texts_added = row_count;

  return jsonb_build_object('texts', texts_added, 'tags', tags_added);
end;
$$;

-- Points imported notes at the sources they name: [note path, source path, the
-- note's source as imported]. A note whose source has changed since is left alone.
create function public.import_vault_sources(p_workspace_id uuid, p_sources jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  pointed integer;
begin
  update public.notes n
  set source_id = s.id
  from jsonb_array_elements(p_sources) item
  join public.notes s on s.workspace_id = p_workspace_id and s.source_path = item ->> 1 and s.kind = 'source'
  where n.workspace_id = p_workspace_id
    and n.source_path = item ->> 0
    and n.source = item ->> 2
    and n.source_id is null
    and n.id <> s.id;
  get diagnostics pointed = row_count;
  return pointed;
end;
$$;

-- Sorts the notes already imported, all of them or none. `p_sort` holds:
--   tags:   the tag names needed
--   texts:  [{id, shelf, tag, was, source, page, tags, links}] notes that are tag files or templates, with what their files gave them
--   notes:  [{id, was, sourceWas, kind, inInbox, sourceType, source, sourceId, tags}] the rest
--   sources: [[note id, source id]] for notes sorted already
-- Only a note not sorted yet, whose kind and source are as they were read, changes, so running it
-- twice does nothing and a kind changed meanwhile stays. Titles, bodies and
-- updated_at are never touched. A tag file or template that an essay gathered,
-- that holds an image, or that the writer gave a kind, tag, source or link of
-- their own stays a note; their ids come back.
create function public.sort_vault_notes(p_workspace_id uuid, p_sort jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  kept uuid[];
  moving uuid[];
  tag_files uuid[];
begin
  insert into public.tags (workspace_id, name)
  select distinct on (lower(btrim(tag.name))) p_workspace_id, btrim(tag.name)
  from jsonb_array_elements_text(p_sort -> 'tags') with ordinality tag(name, at)
  order by lower(btrim(tag.name)), tag.at
  on conflict (workspace_id, (lower(name))) do nothing;

  select
    coalesce(array_agg(n.id) filter (where held.is), '{}'),
    coalesce(array_agg(n.id) filter (where not held.is), '{}')
  into kept, moving
  from jsonb_array_elements(p_sort -> 'texts') item
  join public.notes n on n.id = (item ->> 'id')::uuid and n.workspace_id = p_workspace_id and n.sorted_at is null
  cross join lateral (
    select exists (select 1 from public.piece_notes p where p.note_id = n.id)
      or exists (select 1 from public.note_images i where i.note_id = n.id)
      or exists (
        select 1 from public.vault_texts x where x.workspace_id = p_workspace_id and x.source_path = n.source_path
      )
      or n.kind is distinct from item ->> 'was'
      or (n.source is not null and n.source is distinct from item ->> 'source')
      or (n.source_page is not null and n.source_page is distinct from item ->> 'page')
      or exists (
        select 1 from public.note_tags nt join public.tags g on g.id = nt.tag_id
        where nt.note_id = n.id
          and lower(g.name) not in (select lower(name) from jsonb_array_elements_text(item -> 'tags') given(name))
      )
      -- A link to a tag file becomes a tag, so only a template can lose one.
      or (item ->> 'shelf' = 'template' and exists (
        select 1 from (
          select l.note_b as other from public.note_links l where l.note_a = n.id
          union all
          select l.note_a from public.note_links l where l.note_b = n.id
        ) tied
        where not (item -> 'links') ? tied.other::text
      )) as is
  ) held;

  select coalesce(array_agg((item ->> 'id')::uuid), '{}') into tag_files
  from jsonb_array_elements(p_sort -> 'texts') item
  where item ->> 'tag' is not null and (item ->> 'id')::uuid = any (kept || moving);

  -- A link to a tag file is a tag on the note at its other end, and no longer a
  -- link. Each side is looked up by its own index: a vault has thousands.
  with taken as (
    delete from public.note_links l
    where l.workspace_id = p_workspace_id and (l.note_a = any (tag_files) or l.note_b = any (tag_files))
    returning l.note_a, l.note_b
  ),
  tied as (
    select note_a as file, note_b as note from taken
    union all
    select note_b, note_a from taken
  )
  insert into public.note_tags (note_id, tag_id, workspace_id)
  select distinct tied.note, t.id, p_workspace_id
  from tied
  join jsonb_array_elements(p_sort -> 'texts') item on (item ->> 'id')::uuid = tied.file
  join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(item ->> 'tag'))
  where tied.file = any (tag_files) and tied.note <> all (moving)
  on conflict do nothing;

  insert into public.vault_texts (workspace_id, source_path, shelf, title, body, frontmatter, tag_id, created_at)
  select p_workspace_id, n.source_path, item ->> 'shelf', n.title, n.body, n.frontmatter, t.id, n.created_at
  from jsonb_array_elements(p_sort -> 'texts') item
  join public.notes n on n.id = (item ->> 'id')::uuid
  left join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(item ->> 'tag'))
  where n.id = any (moving);

  delete from public.notes n where n.workspace_id = p_workspace_id and n.id = any (moving);
  update public.notes n set sorted_at = now() where n.workspace_id = p_workspace_id and n.id = any (kept);

  with sorted as (
    update public.notes n
    set kind = item ->> 'kind',
      in_inbox = (item ->> 'inInbox')::boolean,
      source_type = item ->> 'sourceType',
      source = item ->> 'source',
      source_id = coalesce((item ->> 'sourceId')::uuid, n.source_id),
      sorted_at = now()
    from jsonb_array_elements(p_sort -> 'notes') item
    where n.id = (item ->> 'id')::uuid
      and n.workspace_id = p_workspace_id
      and n.sorted_at is null
      and n.kind is not distinct from item ->> 'was'
      and n.source is not distinct from item ->> 'sourceWas'
    returning n.id, item -> 'tags' as tags
  )
  insert into public.note_tags (note_id, tag_id, workspace_id)
  select distinct sorted.id, t.id, p_workspace_id
  from sorted
  cross join jsonb_array_elements_text(sorted.tags) tag(name)
  join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(tag.name))
  on conflict do nothing;

  update public.notes n
  set source_id = s.id
  from jsonb_array_elements(p_sort -> 'sources') item
  join public.notes s
    on s.id = (item ->> 1)::uuid and s.workspace_id = p_workspace_id and s.kind = 'source'
  where n.id = (item ->> 0)::uuid
    and n.workspace_id = p_workspace_id
    and n.source_id is null
    and n.source is not null
    and n.id <> s.id;

  return to_jsonb(kept);
end;
$$;

revoke execute on function public.import_vault_texts(uuid, jsonb) from public, anon;
revoke execute on function public.import_vault_sources(uuid, jsonb) from public, anon;
revoke execute on function public.sort_vault_notes(uuid, jsonb) from public, anon;
grant execute on function public.import_vault_texts(uuid, jsonb) to authenticated;
grant execute on function public.import_vault_sources(uuid, jsonb) to authenticated;
grant execute on function public.sort_vault_notes(uuid, jsonb) to authenticated;
