-- Tags and links for the atomic essays written in Hone (decision 0060). Two new
-- tables, empty to begin with: no row anywhere else is changed. A row is only
-- ever made by the writer. What an essay gathered (piece_notes) stays apart: that
-- is what it is being written from, and a link is what it belongs with.

create table public.piece_tags (
  piece_id uuid not null,
  tag_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (piece_id, tag_id),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  foreign key (tag_id, workspace_id) references public.tags (id, workspace_id) on delete cascade
);

create index piece_tags_piece_id_workspace_id_idx on public.piece_tags (piece_id, workspace_id);
create index piece_tags_tag_id_workspace_id_idx on public.piece_tags (tag_id, workspace_id);
create index piece_tags_workspace_id_idx on public.piece_tags (workspace_id);

create table public.piece_links (
  piece_id uuid not null,
  note_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (piece_id, note_id),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index piece_links_piece_id_workspace_id_idx on public.piece_links (piece_id, workspace_id);
create index piece_links_note_id_workspace_id_idx on public.piece_links (note_id, workspace_id);
create index piece_links_workspace_id_idx on public.piece_links (workspace_id);

alter table public.piece_tags enable row level security;
alter table public.piece_links enable row level security;
revoke all on public.piece_tags, public.piece_links from anon, authenticated;
grant select, insert, delete on public.piece_tags, public.piece_links to authenticated;

create policy "members read their workspace's essays' tags"
  on public.piece_tags for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add their workspace's essays' tags"
  on public.piece_tags for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members remove their workspace's essays' tags"
  on public.piece_tags for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's essays' links"
  on public.piece_links for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add their workspace's essays' links"
  on public.piece_links for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members remove their workspace's essays' links"
  on public.piece_links for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- The functions below are as they were, each also reading or carrying the two
-- new tables, so a tag's count, merge and delete take in the essays it is on,
-- and a note deleted and put back is still linked to the essays it was.

-- As in 20261225160000_merge_undo_edited.sql.
create or replace function public.tags_with_counts()
returns table (id uuid, name text, items bigint, file_path text, file_has_text boolean)
language sql
volatile
security invoker
set search_path = ''
as $$
  delete from tag_files.merge_undos u where u.created_at < now() - interval '10 minutes';

  select
    t.id,
    t.name,
    (select count(*) from public.note_tags nt where nt.tag_id = t.id and nt.workspace_id = t.workspace_id)
      + (select count(*) from public.piece_tags pt where pt.tag_id = t.id and pt.workspace_id = t.workspace_id),
    f.source_path,
    coalesce(f.has_text, false)
  from public.tags t
  left join lateral (
    select x.source_path, btrim(x.body) <> '' as has_text
    from public.vault_texts x
    where x.tag_id = t.id and x.workspace_id = t.workspace_id
    order by x.source_path
    limit 1
  ) f on true
  order by lower(t.name), t.id;
$$;

-- As in 20261225140000_manage_tags.sql.
create or replace function public.tags_in_common(p_source uuid, p_target uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select (
    (
      select count(*)
      from public.note_tags a
      join public.note_tags b on b.note_id = a.note_id and b.tag_id = p_target
      where a.tag_id = p_source
    ) + (
      select count(*)
      from public.piece_tags a
      join public.piece_tags b on b.piece_id = a.piece_id and b.tag_id = p_target
      where a.tag_id = p_source
    )
  )::integer;
$$;

-- As in 20261225150000_merge_undo.sql.
create or replace function public.merge_tags(p_source uuid, p_target uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  source jsonb;
  target_name text;
  target_path text;
  file record;
  new_path text;
  taggings jsonb;
  moved_notes jsonb;
  moved integer;
  carried integer;
  piece_taggings jsonb;
  moved_pieces jsonb;
  pieces_moved integer;
  pieces_carried integer;
  total integer;
  file_went text;
  files jsonb := '[]'::jsonb;
  links jsonb := '[]'::jsonb;
  undo uuid;
begin
  select t.workspace_id into workspace from public.tags t where t.id = p_source;
  if workspace is null or not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;
  if p_source = p_target then
    raise exception 'A tag cannot be merged into itself.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tags:' || workspace::text, 0));

  -- Both must still be here, in the one workspace, now that the lock is held.
  select t.name into target_name from public.tags t where t.id = p_target and t.workspace_id = workspace;
  select jsonb_build_object('id', t.id, 'name', t.name, 'created_at', t.created_at) into source
  from public.tags t where t.id = p_source;
  if target_name is null or source is null then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;

  delete from tag_files.merge_undos u
  where u.workspace_id = workspace and u.created_at < now() - interval '10 minutes';

  select coalesce(jsonb_agg(jsonb_build_object('note_id', nt.note_id, 'created_at', nt.created_at)), '[]'::jsonb), count(*)
  into taggings, carried
  from public.note_tags nt where nt.tag_id = p_source;

  with added as (
    insert into public.note_tags (note_id, tag_id, workspace_id, created_at)
    select nt.note_id, p_target, workspace, nt.created_at
    from public.note_tags nt
    where nt.tag_id = p_source
    on conflict (note_id, tag_id) do nothing
    returning note_id
  )
  select coalesce(jsonb_agg(a.note_id), '[]'::jsonb), count(*) into moved_notes, moved from added a;

  -- The same for the essays written in Hone.
  select coalesce(jsonb_agg(jsonb_build_object('piece_id', pt.piece_id, 'created_at', pt.created_at)), '[]'::jsonb), count(*)
  into piece_taggings, pieces_carried
  from public.piece_tags pt where pt.tag_id = p_source;

  with added as (
    insert into public.piece_tags (piece_id, tag_id, workspace_id, created_at)
    select pt.piece_id, p_target, workspace, pt.created_at
    from public.piece_tags pt
    where pt.tag_id = p_source
    on conflict (piece_id, tag_id) do nothing
    returning piece_id
  )
  select coalesce(jsonb_agg(a.piece_id), '[]'::jsonb), count(*) into moved_pieces, pieces_moved from added a;

  -- The file of the tag merged into, if it has one: links are pointed at it.
  select x.source_path into target_path
  from public.vault_texts x
  where x.tag_id = p_target and x.workspace_id = workspace
  order by x.source_path
  limit 1;

  for file in
    select x.id, x.source_path, x.title, x.body, x.frontmatter, x.created_at, btrim(x.body) <> '' as has_text
    from public.vault_texts x
    where x.tag_id = p_source and x.workspace_id = workspace
    order by x.source_path
  loop
    if target_path is null then
      new_path := tag_files.moved_path(file.source_path, target_name);
      if new_path is not null and new_path <> file.source_path and (
        exists (
          select 1 from public.vault_texts o
          where o.workspace_id = workspace and lower(o.source_path) = lower(new_path) and o.id <> file.id
        ) or exists (
          select 1 from public.notes n
          where n.workspace_id = workspace and lower(n.source_path) = lower(new_path)
        )
      ) then
        new_path := null;
      end if;
    else
      new_path := null;
    end if;

    if new_path is not null then
      -- The tag merged into has no file of its own: this one becomes its file.
      update public.vault_texts x
      set
        source_path = new_path,
        tag_id = p_target,
        title = case
          when x.title = regexp_replace(substring(file.source_path from '[^/]*$'), '\.[Mm][Dd]$', '')
            and (x.frontmatter is null or x.frontmatter !~ '(^|\n)title:') then target_name
          else x.title
        end
      where x.id = file.id;
      links := links || tag_files.relink(workspace, file.id, file.source_path, new_path);
      target_path := new_path;
      file_went := coalesce(file_went, 'renamed');
      files := files || jsonb_build_object(
        'went', 'renamed', 'id', file.id, 'source_path', file.source_path, 'title', file.title, 'moved_to', new_path
      );
      continue;
    end if;

    if target_path is not null then
      links := links || tag_files.relink(workspace, file.id, file.source_path, target_path);
    end if;
    if file.has_text then
      -- Text is never dropped. The file stays, tied to no tag.
      update public.vault_texts x set tag_id = null where x.id = file.id;
      file_went := 'kept';
      files := files || jsonb_build_object('went', 'kept', 'id', file.id);
    else
      delete from public.vault_texts x where x.id = file.id;
      file_went := coalesce(file_went, 'dropped');
      files := files || jsonb_build_object(
        'went', 'dropped', 'id', file.id, 'source_path', file.source_path, 'title', file.title,
        'body', file.body, 'frontmatter', file.frontmatter, 'created_at', file.created_at
      );
    end if;
  end loop;

  delete from public.tags t where t.id = p_source;

  insert into tag_files.merge_undos (workspace_id, snapshot)
  values (workspace, jsonb_build_object(
    'source', source, 'target', p_target, 'taggings', taggings, 'moved', moved_notes, 'files', files, 'links', links,
    'piece_taggings', piece_taggings, 'moved_pieces', moved_pieces
  ))
  returning id into undo;

  select (select count(*) from public.note_tags nt where nt.tag_id = p_target)
    + (select count(*) from public.piece_tags pt where pt.tag_id = p_target)
  into total;
  return jsonb_build_object(
    'moved', moved + pieces_moved,
    'already', carried - moved + pieces_carried - pieces_moved,
    'items', total,
    'file', file_went,
    'undo', undo
  );
end;
$$;

-- As in 20261225160000_merge_undo_edited.sql.
create or replace function public.undo_merge(p_undo uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  snap jsonb;
  taken timestamptz;
  source uuid;
  target uuid;
  l record;
  now_body text;
  now_title text;
  back jsonb;
  kept jsonb := '[]'::jsonb;
begin
  select u.workspace_id into workspace from tag_files.merge_undos u where u.id = p_undo;
  if workspace is null or not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    raise exception 'Nothing to undo.' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tags:' || workspace::text, 0));

  delete from tag_files.merge_undos u
  where u.workspace_id = workspace and u.id <> p_undo and u.created_at < now() - interval '10 minutes';

  -- Taken here, under the lock, so a second undo of the same merge finds nothing.
  delete from tag_files.merge_undos u where u.id = p_undo returning u.snapshot, u.created_at into snap, taken;
  if not found then
    raise exception 'Nothing to undo.' using errcode = 'P0002';
  end if;
  if taken < now() - interval '10 minutes' then
    -- Too old: it is cleared, and this must not roll the clearing back.
    return jsonb_build_object('expired', true);
  end if;
  source := (snap #>> '{source,id}')::uuid;
  target := (snap ->> 'target')::uuid;

  insert into public.tags (id, workspace_id, name, created_at)
  values (source, workspace, snap #>> '{source,name}', (snap #>> '{source,created_at}')::timestamptz);

  insert into public.note_tags (note_id, tag_id, workspace_id, created_at)
  select t.note_id, source, workspace, t.created_at
  from jsonb_to_recordset(snap -> 'taggings') as t (note_id uuid, created_at timestamptz)
  where exists (select 1 from public.notes o where o.id = t.note_id and o.workspace_id = workspace)
  on conflict (note_id, tag_id) do nothing;

  delete from public.note_tags nt
  where nt.tag_id = target
    and nt.workspace_id = workspace
    and nt.note_id in (select (value #>> '{}')::uuid from jsonb_array_elements(snap -> 'moved'));

  insert into public.piece_tags (piece_id, tag_id, workspace_id, created_at)
  select t.piece_id, source, workspace, t.created_at
  from jsonb_to_recordset(coalesce(snap -> 'piece_taggings', '[]'::jsonb)) as t (piece_id uuid, created_at timestamptz)
  where exists (select 1 from public.pieces x where x.id = t.piece_id and x.workspace_id = workspace)
  on conflict (piece_id, tag_id) do nothing;

  delete from public.piece_tags pt
  where pt.tag_id = target
    and pt.workspace_id = workspace
    and pt.piece_id in (
      select (value #>> '{}')::uuid from jsonb_array_elements(coalesce(snap -> 'moved_pieces', '[]'::jsonb))
    );

  -- The file that became the other tag's goes back to its name and its tag.
  update public.vault_texts x
  set source_path = f.source_path, title = f.title, tag_id = source
  from jsonb_to_recordset(snap -> 'files') as f (went text, id uuid, source_path text, title text, moved_to text)
  where f.went = 'renamed' and x.id = f.id and x.workspace_id = workspace and x.source_path = f.moved_to;

  update public.vault_texts x
  set tag_id = source
  from jsonb_to_recordset(snap -> 'files') as f (went text, id uuid)
  where f.went = 'kept' and x.id = f.id and x.workspace_id = workspace and x.tag_id is null and x.shelf = 'tag';

  insert into public.vault_texts (id, workspace_id, source_path, shelf, title, body, frontmatter, tag_id, created_at)
  select f.id, workspace, f.source_path, 'tag', f.title, f.body, f.frontmatter, source, f.created_at
  from jsonb_to_recordset(snap -> 'files') as f (
    went text, id uuid, source_path text, title text, body text, frontmatter text, created_at timestamptz
  )
  where f.went = 'dropped'
  on conflict do nothing;

  -- A text rewritten for two files goes back to how it began: its first
  -- "before", if it still reads as its last "after". Edited since, only the
  -- links the merge changed go back.
  for l in
    select distinct on (e."in", e.id)
      e."in" as held,
      e.id,
      e.before,
      last_value(e.after) over rewrites as after,
      last_value(e.text) over rewrites as text
    from rows from (
      jsonb_to_recordset(snap -> 'links') as ("in" text, id uuid, before text, after text, text text)
    ) with ordinality as e ("in", id, before, after, text, at)
    window rewrites as (partition by e."in", e.id order by e.at rows between unbounded preceding and unbounded following)
    order by e."in", e.id, e.at
  loop
    if l.held = 'notes' then
      select n.body, n.title into now_body, now_title from public.notes n where n.id = l.id and n.workspace_id = workspace for update;
    else
      select x.body, x.title into now_body, now_title from public.vault_texts x where x.id = l.id and x.workspace_id = workspace for update;
    end if;
    continue when not found;

    if md5(now_body) = l.after then
      back := jsonb_build_object('body', l.before, 'whole', true);
    elsif l.text is null then
      back := jsonb_build_object('body', now_body, 'whole', false);
    else
      back := tag_files.unlinked(now_body, l.before, l.text);
    end if;

    if back ->> 'body' <> now_body then
      if l.held = 'notes' then
        update public.notes n set body = back ->> 'body' where n.id = l.id;
      else
        update public.vault_texts x set body = back ->> 'body' where x.id = l.id;
      end if;
    end if;
    if not (back ->> 'whole')::boolean then
      kept := kept || jsonb_build_object('in', l.held, 'id', l.id, 'title', now_title);
    end if;
  end loop;

  return jsonb_build_object('kept', kept);
end;
$$;

-- As in 20261225140000_manage_tags.sql.
create or replace function public.delete_tag(p_tag uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  snapshot jsonb;
begin
  select t.workspace_id into workspace from public.tags t where t.id = p_tag;
  if workspace is null or not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tags:' || workspace::text, 0));

  select jsonb_build_object(
    'tag', jsonb_build_object('id', t.id, 'workspace_id', t.workspace_id, 'name', t.name, 'created_at', t.created_at),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('note_id', nt.note_id, 'created_at', nt.created_at))
      from public.note_tags nt where nt.tag_id = t.id
    ), '[]'::jsonb),
    'pieces', coalesce((
      select jsonb_agg(jsonb_build_object('piece_id', pt.piece_id, 'created_at', pt.created_at))
      from public.piece_tags pt where pt.tag_id = t.id
    ), '[]'::jsonb),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'source_path', x.source_path, 'title', x.title, 'body', x.body,
        'frontmatter', x.frontmatter, 'created_at', x.created_at
      ))
      from public.vault_texts x
      where x.tag_id = t.id and x.workspace_id = t.workspace_id and btrim(x.body) = ''
    ), '[]'::jsonb),
    'kept', coalesce((
      select jsonb_agg(x.id)
      from public.vault_texts x
      where x.tag_id = t.id and x.workspace_id = t.workspace_id and btrim(x.body) <> ''
    ), '[]'::jsonb)
  )
  into snapshot
  from public.tags t
  where t.id = p_tag;

  if snapshot is null then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;

  delete from public.vault_texts x
  where x.id in (select (f ->> 'id')::uuid from jsonb_array_elements(snapshot -> 'files') f);
  -- The tag takes its place on every item with it, and unties any file left.
  delete from public.tags t where t.id = p_tag;
  return snapshot;
end;
$$;

create or replace function public.restore_tag(snapshot jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  g jsonb := snapshot -> 'tag';
  tag uuid := (g ->> 'id')::uuid;
  workspace uuid := (g ->> 'workspace_id')::uuid;
begin
  if tag is null or workspace is null then
    raise exception 'Nothing to restore.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tags:' || workspace::text, 0));

  if exists (select 1 from public.tags t where t.id = tag) then
    return;
  end if;

  insert into public.tags (id, workspace_id, name, created_at)
  values (tag, workspace, g ->> 'name', (g ->> 'created_at')::timestamptz);

  insert into public.note_tags (note_id, tag_id, workspace_id, created_at)
  select n.note_id, tag, workspace, n.created_at
  from jsonb_to_recordset(snapshot -> 'notes') as n (note_id uuid, created_at timestamptz)
  where exists (select 1 from public.notes o where o.id = n.note_id and o.workspace_id = workspace)
  on conflict (note_id, tag_id) do nothing;

  insert into public.piece_tags (piece_id, tag_id, workspace_id, created_at)
  select p.piece_id, tag, workspace, p.created_at
  from jsonb_to_recordset(coalesce(snapshot -> 'pieces', '[]'::jsonb)) as p (piece_id uuid, created_at timestamptz)
  where exists (select 1 from public.pieces x where x.id = p.piece_id and x.workspace_id = workspace)
  on conflict (piece_id, tag_id) do nothing;

  insert into public.vault_texts (id, workspace_id, source_path, shelf, title, body, frontmatter, tag_id, created_at)
  select f.id, workspace, f.source_path, 'tag', f.title, f.body, f.frontmatter, tag, f.created_at
  from jsonb_to_recordset(snapshot -> 'files') as f (
    id uuid, source_path text, title text, body text, frontmatter text, created_at timestamptz
  )
  on conflict do nothing;

  update public.vault_texts x
  set tag_id = tag
  where x.workspace_id = workspace
    and x.tag_id is null
    and x.shelf = 'tag'
    and x.id in (select (value #>> '{}')::uuid from jsonb_array_elements(snapshot -> 'kept'));
end;
$$;

-- As in 20261227160000_leave_unlinked.sql.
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
    'piece_links', coalesce((
      select jsonb_agg(jsonb_build_object('piece_id', l.piece_id, 'created_at', l.created_at))
      from public.piece_links l where l.note_id = n.id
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

  insert into public.piece_links (piece_id, note_id, workspace_id, created_at)
  select l.piece_id, note, workspace, l.created_at
  from jsonb_to_recordset(coalesce(snapshot -> 'piece_links', '[]'::jsonb)) as l (piece_id uuid, created_at timestamptz)
  where exists (select 1 from public.pieces x where x.id = l.piece_id and x.workspace_id = workspace);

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
