-- Home shows the days the writer worked (decision 0055), so the day a thing was
-- brought in from a vault must never read as the day it was made.

-- The day a vault file says it was written: its first line, as the app reads it
-- (scaffoldDate in src/lib/vault/scaffold.ts). The database works it out from
-- the text on every save, whichever build saves it, so it follows the date line
-- when that is edited. It is text, not a date, because a line such as
-- 2022-02-31 must not refuse the save; the app drops a day that never was. Null
-- on a note made in Hone, whose day is the day it was made, and on a vault file
-- that does not say.
alter table public.notes add column written_day text generated always as (
  case
    when source_path is not null and (scaffold is null or scaffold ~ '^date')
      then substring(body from '^(\d{4}-\d{2}-\d{2})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?[ \t\r]*(?:\n|$)')
  end
) stored;

-- Whether an import made the link, out of the files' own text, or the writer did.
alter table public.note_links add column imported boolean not null default false;

-- The links already here. An import makes them many at a time, which gives them
-- one created_at, minutes after it makes the notes; the writer makes one at a
-- time. Where it cannot be told, the link is left out of the writer's count.
update public.note_links l
set imported = true
from public.notes a, public.notes b
where a.id = l.note_a and b.id = l.note_b
  and a.source_path is not null and b.source_path is not null
  and (
    l.created_at < greatest(a.created_at, b.created_at) + interval '1 hour'
    or exists (
      select 1 from public.note_links o
      where o.workspace_id = l.workspace_id and o.created_at = l.created_at
        and (o.note_a, o.note_b) <> (l.note_a, l.note_b)
    )
  );

-- As in 20261215003901_vault_import.sql, marking what it makes.
create or replace function public.import_vault_links(p_workspace_id uuid, p_links jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  links_added integer;
begin
  insert into public.note_links (note_a, note_b, workspace_id, imported)
  select distinct least(one.id, other.id), greatest(one.id, other.id), p_workspace_id, true
  from jsonb_array_elements(p_links) pair
  join public.notes one on one.workspace_id = p_workspace_id and one.source_path = pair ->> 0
  join public.notes other on other.workspace_id = p_workspace_id and other.source_path = pair ->> 1
  where one.id <> other.id
  on conflict do nothing;
  get diagnostics links_added = row_count;
  return links_added;
end;
$$;

-- As in 20261226091000_note_scaffold.sql, keeping the mark through a delete and its undo.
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

-- As in 20261226092000_source_read.sql, with the mark.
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
