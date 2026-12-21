-- Where in its source a note comes from: a page, pages, a chapter or a
-- timestamp, as the writer gives it (decision 0037). The source itself stays
-- in notes.source. The notes policies cover the new column as they cover the
-- rest of the row.

alter table public.notes
  add column source_page text check (char_length(source_page) <= 100);

grant update (source_page) on public.notes to authenticated;

-- A vault note's source: and page: come in with it. Otherwise as in
-- 20261215020004_vault_import_tag_spelling.sql.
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
    insert into public.notes (workspace_id, title, body, kind, in_inbox, source_path, frontmatter, source, source_page)
    select
      p_workspace_id,
      note ->> 'title',
      coalesce(note ->> 'body', ''),
      note ->> 'kind',
      false,
      note ->> 'path',
      note ->> 'frontmatter',
      note ->> 'source',
      note ->> 'page'
    from jsonb_array_elements(p_notes) note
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

-- Undo after a delete puts the page back too. Otherwise as in
-- 20261216121751_note_delete_and_restore.sql; grants stay as they were.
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
    id, workspace_id, title, body, source, source_page, kind, in_inbox, source_path, frontmatter, created_at, updated_at
  )
  values (
    note, workspace, n ->> 'title', n ->> 'body', n ->> 'source', n ->> 'source_page', n ->> 'kind',
    (n ->> 'in_inbox')::boolean, n ->> 'source_path', n ->> 'frontmatter',
    (n ->> 'created_at')::timestamptz, (n ->> 'updated_at')::timestamptz
  );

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
