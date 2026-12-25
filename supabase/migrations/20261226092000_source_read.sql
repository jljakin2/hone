-- A vault note names its source in a closing "Source" section, which the app
-- reads (decision 0046). 20261226090000_read_first.sql had the notes already
-- here read again by marking them unsorted, for the sort that runs when a page
-- opens. But every build sorts on a page load, and one that cannot read the
-- section takes the mark and reads nothing. So the reading has a mark of its
-- own, which only a build that can read knows: source_read_at, null on a vault
-- note whose text has not been read for its source. Nothing here marks a note
-- unsorted, and the sort is left as it is.
alter table public.notes add column source_read_at timestamptz;
grant update (source_read_at) on public.notes to authenticated;

create index notes_source_unread on public.notes (workspace_id)
  where source_path is not null and source_read_at is null;

-- What the app read in each note sent: [note, the source as written, the
-- writer's own source it names], either of the last two null. It fills only
-- what is empty: the written source where the note has none, and the link
-- where it has none and the one named is a source of this workspace. A source,
-- a note in the inbox, and a note read already are marked and otherwise left.
-- It writes no other column: not the title, text, kind, tags, links, places or
-- updated_at, so a note still as it came in stays so.
create function public.read_vault_sources(p_workspace_id uuid, p_sources jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  found integer;
begin
  -- Said outright, so a call for someone else's workspace fails and is not quietly empty.
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;

  with read as (
    select (item ->> 0)::uuid as id, nullif(btrim(item ->> 1), '') as source, (item ->> 2)::uuid as source_id
    from jsonb_array_elements(p_sources) item
  ),
  waiting as (
    select n.id, n.source is null and n.source_id is null and not n.in_inbox and n.kind is distinct from 'source' as open,
      read.source, read.source_id
    from public.notes n
    join read on read.id = n.id
    where n.workspace_id = p_workspace_id and n.source_path is not null and n.source_read_at is null
    for update of n
  ),
  marked as (
    update public.notes n
    set source_read_at = now(),
      source = case when w.open then w.source else n.source end,
      -- Set with the words, so the trigger that matches a source by its title alone stands aside.
      source_id = case
        when w.open and w.source is not null then (
          select s.id from public.notes s
          where s.id = w.source_id and s.workspace_id = p_workspace_id and s.kind = 'source' and s.id <> n.id
        )
        else n.source_id
      end
    from waiting w
    where n.id = w.id
    returning w.open and w.source is not null as captured
  )
  select count(*) filter (where captured) into found from marked;
  return found;
end;
$$;

revoke execute on function public.read_vault_sources(uuid, jsonb) from public, anon;
grant execute on function public.read_vault_sources(uuid, jsonb) to authenticated;

-- The import, as in 20261226091000_note_scaffold.sql, saying of each note that its text has been read for its source.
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
    insert into public.notes (workspace_id, title, body, kind, in_inbox, source_path, frontmatter, source, source_page, source_type, scaffold, source_read_at, sorted_at)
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
      -- A page that sends a file's lines is one that read its text for its source too. An older page's notes wait to be read.
      case when note ? 'scaffold' then now() end,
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

-- Undoing a delete. As in 20261226091000_note_scaffold.sql, which keeps the
-- note's lines and its place on the graph, and as in
-- 20261225200000_restore_note_keeps_essay_dates.sql, which leaves each essay's
-- date as it was: the two were written apart, and this is both.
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
