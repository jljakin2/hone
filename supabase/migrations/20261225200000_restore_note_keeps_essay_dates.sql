-- Undoing a delete puts a note back into its essays. That is not the writer
-- working on them, so their dates stay as they were. Otherwise as in
-- 20261223120000_vault_shelves.sql.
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
