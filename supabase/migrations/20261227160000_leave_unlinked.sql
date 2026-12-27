-- Working through the primitives with no links (decision 0058).

-- The ones the writer has said are to stay without links. A row of its own, so
-- saying so changes nothing of the note, its date included. No row is made here.
create table public.notes_left_unlinked (
  note_id uuid primary key,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index notes_left_unlinked_workspace_id_idx on public.notes_left_unlinked (workspace_id);
create index notes_left_unlinked_note_id_workspace_id_idx on public.notes_left_unlinked (note_id, workspace_id);

alter table public.notes_left_unlinked enable row level security;
revoke all on public.notes_left_unlinked from anon, authenticated;
grant select, insert, delete on public.notes_left_unlinked to authenticated;

create policy "members read their workspace's notes left unlinked"
  on public.notes_left_unlinked for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add their workspace's notes left unlinked"
  on public.notes_left_unlinked for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members remove their workspace's notes left unlinked"
  on public.notes_left_unlinked for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- As in 20261227011600_give_back_link_asks.sql, with 400 asks a day in place of
-- 100: going through the list asks about one note after another.
create or replace function link_suggestions.take_ask(workspace uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  most constant integer := 400;
  today constant date := (now() at time zone 'utc')::date;
  given uuid;
begin
  if not exists (
    select 1 from public.workspace_members m where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    return null;
  end if;

  insert into public.link_ask_days as d (workspace_id, day, asks)
  values (workspace, today, 1)
  on conflict (workspace_id) do update
    set asks = case when d.day = excluded.day then d.asks + 1 else 1 end, day = excluded.day
    where d.day <> excluded.day or d.asks < most;
  if not found then
    return null;
  end if;

  delete from link_suggestions.asks_taken t where t.workspace_id = workspace and t.day <> today;
  insert into link_suggestions.asks_taken (workspace_id, day) values (workspace, today) returning ticket into given;
  return given;
end;
$$;

-- As in 20261226202328_suggested_links.sql, keeping that a note was left
-- unlinked through a delete and its undo.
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
    ), '[]'::jsonb),
    -- When the writer left it unlinked, or null.
    'left_unlinked', (
      select u.created_at from public.notes_left_unlinked u where u.note_id = n.id
    )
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

  insert into public.notes_left_unlinked (note_id, workspace_id, created_at)
  select note, workspace, (snapshot ->> 'left_unlinked')::timestamptz
  where snapshot ->> 'left_unlinked' is not null;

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
