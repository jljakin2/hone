-- Which of a vault file's own lines a note's page keeps out of sight: the kinds
-- of line its text opened with as it came from the vault ("date,tags,title"),
-- and "+source" if it closed with a Source section; "" when it had none. It is
-- written down when the file comes in, from the file's own text, so nothing
-- typed afterwards on any screen can be taken for one of the vault's lines. A
-- line typed later in the same form is the writer's words and is always shown.
-- A note made in Hone has none (null).
alter table public.notes
  add column scaffold text check (scaffold ~ '^(date|tags|source|title)?(,(date|tags|source|title))*([+]source)?$');

-- A note changed in Hone before this existed has no record; the page that
-- first saves it writes down what it reads then.
grant update (scaffold) on public.notes to authenticated;

-- Vault notes already here that nothing in Hone has changed: an import gives
-- created_at and updated_at the same time, and every save, from any screen,
-- moves updated_at. Their text is still the file's, so their lines are read
-- from it by the app's own reader the next time a page opens, in the step
-- that sorts a vault (decision 0043), and kept through these two.
create index notes_without_shape on public.notes (workspace_id)
  where source_path is not null and scaffold is null;

-- With no workspace named: in any the reader belongs to, which is how a page asks whether any wait.
create function public.vault_notes_without_shape(p_workspace_id uuid default null)
returns table (id uuid, title text, source text, body text)
language sql
stable
security invoker
set search_path = ''
as $$
  select n.id, n.title, n.source, n.body
  from public.notes n
  where (p_workspace_id is null or n.workspace_id = p_workspace_id)
    and n.source_path is not null
    and n.scaffold is null
    and n.updated_at = n.created_at
  order by n.id;
$$;

create function public.record_vault_shapes(p_workspace_id uuid, p_shapes jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  -- Only one still as it came in. updated_at is left alone, so it stays so.
  update public.notes n
  set scaffold = item ->> 1
  from jsonb_array_elements(p_shapes) item
  where n.id = (item ->> 0)::uuid
    and n.workspace_id = p_workspace_id
    and n.source_path is not null
    and n.scaffold is null
    and n.updated_at = n.created_at;
$$;

revoke execute on function public.vault_notes_without_shape(uuid) from public, anon;
revoke execute on function public.record_vault_shapes(uuid, jsonb) from public, anon;
grant execute on function public.vault_notes_without_shape(uuid) to authenticated;
grant execute on function public.record_vault_shapes(uuid, jsonb) to authenticated;

-- The import, as in 20261223120000_vault_shelves.sql, writing down each file's lines as it comes in.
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
    insert into public.notes (workspace_id, title, body, kind, in_inbox, source_path, frontmatter, source, source_page, source_type, scaffold, sorted_at)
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
      -- Its own lines, as the page that read the file found them.
      note ->> 'scaffold',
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

-- As in 20261223120000_vault_shelves.sql, keeping it and the note's place on the graph through a delete and its undo.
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
    ), '[]'::jsonb),
    -- Where it sits on the graph.
    'place', coalesce((
      select jsonb_agg(jsonb_build_object('x', m.x, 'y', m.y, 'created_at', m.created_at))
      from public.map_places m where m.note_id = n.id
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
    source_type, source_id, sorted_at, scaffold, created_at, updated_at
  )
  values (
    note, workspace, n ->> 'title', n ->> 'body', n ->> 'source', n ->> 'source_page', n ->> 'kind',
    (n ->> 'in_inbox')::boolean, n ->> 'source_path', n ->> 'frontmatter',
    n ->> 'source_type',
    (select s.id from public.notes s where s.id = (n ->> 'source_id')::uuid and s.workspace_id = workspace),
    (n ->> 'sorted_at')::timestamptz,
    n ->> 'scaffold',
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
end;
$$;
