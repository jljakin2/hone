-- A merge can be undone, as a delete can (decision 0044). merge_tags keeps
-- what it changed, and undo_merge puts it back: the merged tag, the items it
-- was on, its vault file, and every link the merge rewrote, byte for byte.
--
-- The link rewrite is also made exact: it keeps the spaces a link was written
-- with, leaves code alone, as the import does when it reads links, and changes
-- a link that gives a folder only when the folder is the file's own.

-- What a merge changed, kept for its undo. It holds text from the writer's
-- notes, so it is short-lived: undo_merge removes its row, and every merge
-- clears the workspace's rows older than ten minutes. The schema is not
-- exposed by the API; only the functions here read it, as the caller.
create table tag_files.merge_undos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create index merge_undos_workspace_id_idx on tag_files.merge_undos (workspace_id);

alter table tag_files.merge_undos enable row level security;

revoke all on tag_files.merge_undos from public, anon;
grant select, insert, delete on tag_files.merge_undos to authenticated;

create policy "members read their workspace's merge undos"
  on tag_files.merge_undos for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members keep a merge undo in their workspace"
  on tag_files.merge_undos for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members clear their workspace's merge undos"
  on tag_files.merge_undos for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- One stretch of a note's text, outside code, with every [[link]] to the file
-- at p_old pointing at p_new instead, and a [[link|#old]] shown as the new
-- tag. The spaces inside a link, its ".md", its heading and the words it shows
-- are kept as written.
create function tag_files.relinked_span(p_text text, p_old text, p_new text, p_alone boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  special constant text := '([\\.^$*+?()\[\]{}|-])';
  old_dir text := regexp_replace(p_old, '[^/]*$', '');
  new_dir text := regexp_replace(p_new, '[^/]*$', '');
  old_name text := regexp_replace(substring(p_old from '[^/]*$'), '\.[Mm][Dd]$', '');
  new_name text := regexp_replace(substring(p_new from '[^/]*$'), '\.[Mm][Dd]$', '');
  name text := regexp_replace(old_name, special, '\\\1', 'g');
  -- In a replacement a backslash starts a reference to what was matched.
  new_name_out text := replace(new_name, '\', '\\');
  folder_out text;
  folder text;
  folders text[] := '{}';
  parts text[];
  i integer;
  -- After the name: ".md", spaces, then a heading or the words shown, up to the closing brackets.
  rest constant text := '(\.md)?(\s*)((?:[#|][^\]\n]*)?)\]\]';
  shown text;
  body text := p_text;
begin
  -- A link may give the file's folder, whole or from any folder down, as the
  -- import finds files. With another file of the same name about, only the
  -- whole folder means this file. Any other folder is another file's.
  if old_dir <> '' then
    parts := string_to_array(rtrim(old_dir, '/'), '/');
    for i in 1 .. (case when p_alone then array_length(parts, 1) else 1 end) loop
      folders := folders || regexp_replace(array_to_string(parts[i:], '/') || '/', special, '\\\1', 'g');
    end loop;
    folder := '(/?(?:' || array_to_string(folders, '|') || '))';
  elsif p_alone then
    folder := '(/)';
  end if;
  folder_out := case when old_dir = new_dir then '\2' else replace(new_dir, '\', '\\') end;
  shown := '(\.md)?(\s*)\|(\s*)#' || name || '(\s*)\]\]';

  if folder is not null then
    body := regexp_replace(body, '\[\[(\s*)' || folder || name || shown, '[[\1' || folder_out || new_name_out || '\3\4|\5#' || new_name_out || '\6]]', 'gi');
    body := regexp_replace(body, '\[\[(\s*)' || folder || name || rest, '[[\1' || folder_out || new_name_out || '\3\4\5]]', 'gi');
  end if;
  if p_alone then
    body := regexp_replace(body, '\[\[(\s*)' || name || shown, '[[\1' || new_name_out || '\2\3|\4#' || new_name_out || '\5]]', 'gi');
    body := regexp_replace(body, '\[\[(\s*)' || name || rest, '[[\1' || new_name_out || '\2\3\4]]', 'gi');
  end if;
  return body;
end;
$$;

-- A note's whole text with its links to the file at p_old pointing at p_new.
-- Code blocks and inline code are left as they are, as the import leaves them
-- when it reads a note's links.
create or replace function tag_files.relinked(p_body text, p_old text, p_new text, p_alone boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  lines text[] := string_to_array(p_body, E'\n');
  line text;
  marker text;
  fence text;
  piece text[];
  done text;
  i integer;
begin
  for i in 1 .. coalesce(array_length(lines, 1), 0) loop
    line := lines[i];
    marker := (regexp_match(line, '^\s*(`{3,}|~{3,})'))[1];
    if fence is not null then
      if marker is not null and left(marker, 1) = left(fence, 1) and length(marker) >= length(fence) then
        fence := null;
      end if;
      continue;
    end if;
    if marker is not null then
      fence := marker;
      continue;
    end if;
    if position('[[' in line) = 0 then
      continue;
    end if;

    done := '';
    loop
      -- Up to the next inline code, the code, and what follows it.
      piece := regexp_match(line, '^(.*?)(`[^`]*`)(.*)$');
      exit when piece is null;
      done := done || tag_files.relinked_span(piece[1], p_old, p_new, p_alone) || piece[2];
      line := piece[3];
    end loop;
    lines[i] := done || tag_files.relinked_span(line, p_old, p_new, p_alone);
  end loop;
  return array_to_string(lines, E'\n');
end;
$$;

-- Points every link to the file that was at p_old at p_new, in the workspace's
-- notes and in its other tag files and templates. Hands back each text it
-- changed as it was, with the md5 of what it became, for undo_merge.
drop function tag_files.relink(uuid, uuid, text, text);

create function tag_files.relink(p_workspace uuid, p_file uuid, p_old text, p_new text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  old_name text := lower(regexp_replace(substring(p_old from '[^/]*$'), '\.[Mm][Dd]$', ''));
  alone boolean;
  in_notes jsonb;
  in_files jsonb;
begin
  if p_old = p_new then
    return '[]'::jsonb;
  end if;
  -- Whether a link that gives only the name can mean no other file.
  select not exists (
    select 1 from public.vault_texts x
    where x.workspace_id = p_workspace and x.id <> p_file
      and lower(regexp_replace(substring(x.source_path from '[^/]*$'), '\.[Mm][Dd]$', '')) = old_name
  ) and not exists (
    select 1 from public.notes n
    where n.workspace_id = p_workspace
      and lower(coalesce(regexp_replace(substring(n.source_path from '[^/]*$'), '\.[Mm][Dd]$', ''), n.title)) = old_name
  ) into alone;

  with hit as (
    select n.id, n.body as before, tag_files.relinked(n.body, p_old, p_new, alone) as after
    from public.notes n
    where n.workspace_id = p_workspace
      and position('[[' in n.body) > 0
      and position(old_name in lower(n.body)) > 0
  ), done as (
    update public.notes n
    set body = hit.after
    from hit
    where n.id = hit.id and hit.after <> hit.before
    returning n.id, hit.before, md5(hit.after) as after
  )
  select coalesce(jsonb_agg(jsonb_build_object('in', 'notes', 'id', d.id, 'before', d.before, 'after', d.after)), '[]'::jsonb)
  into in_notes
  from done d;

  with hit as (
    select x.id, x.body as before, tag_files.relinked(x.body, p_old, p_new, alone) as after
    from public.vault_texts x
    where x.workspace_id = p_workspace
      and position('[[' in x.body) > 0
      and position(old_name in lower(x.body)) > 0
  ), done as (
    update public.vault_texts x
    set body = hit.after
    from hit
    where x.id = hit.id and hit.after <> hit.before
    returning x.id, hit.before, md5(hit.after) as after
  )
  select coalesce(jsonb_agg(jsonb_build_object('in', 'files', 'id', d.id, 'before', d.before, 'after', d.after)), '[]'::jsonb)
  into in_files
  from done d;

  return in_notes || in_files;
end;
$$;

revoke execute on function tag_files.relinked_span(text, text, text, boolean) from public, anon;
revoke execute on function tag_files.relink(uuid, uuid, text, text) from public, anon;
grant execute on function tag_files.relinked_span(text, text, text, boolean) to authenticated;
grant execute on function tag_files.relink(uuid, uuid, text, text) to authenticated;

-- The same merge as before, and it now keeps what it changed. `undo` in what
-- it hands back is what undo_merge takes.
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
    'source', source, 'target', p_target, 'taggings', taggings, 'moved', moved_notes, 'files', files, 'links', links
  ))
  returning id into undo;

  select count(*) into total from public.note_tags nt where nt.tag_id = p_target;
  return jsonb_build_object(
    'moved', moved,
    'already', carried - moved,
    'items', total,
    'file', file_went,
    'undo', undo
  );
end;
$$;

-- Takes a merge back: the merged tag, on every item it was on that is still
-- here; the tag it went into, off the items that only took it in the merge;
-- the merged tag's vault file; and each text whose links the merge rewrote,
-- as it was, unless it has been changed since. P0002 when there is nothing to
-- undo, 23505 when another tag has taken the name since.
create function public.undo_merge(p_undo uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  snap jsonb;
  source uuid;
  target uuid;
begin
  select u.workspace_id, u.snapshot into workspace, snap from tag_files.merge_undos u where u.id = p_undo;
  if workspace is null or not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    raise exception 'Nothing to undo.' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tags:' || workspace::text, 0));

  -- Taken here, under the lock, so a second undo of the same merge finds nothing.
  delete from tag_files.merge_undos u where u.id = p_undo returning u.snapshot into snap;
  if not found then
    raise exception 'Nothing to undo.' using errcode = 'P0002';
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
  -- "before", if it still reads as its last "after".
  update public.notes n
  set body = l.before
  from (
    select distinct on (e.id)
      e.id,
      e.before,
      last_value(e.after) over (partition by e.id order by e.at rows between unbounded preceding and unbounded following) as after
    from rows from (
      jsonb_to_recordset(snap -> 'links') as ("in" text, id uuid, before text, after text)
    ) with ordinality as e ("in", id, before, after, at)
    where e."in" = 'notes'
    order by e.id, e.at
  ) l
  where n.id = l.id and n.workspace_id = workspace and md5(n.body) = l.after;

  update public.vault_texts x
  set body = l.before
  from (
    select distinct on (e.id)
      e.id,
      e.before,
      last_value(e.after) over (partition by e.id order by e.at rows between unbounded preceding and unbounded following) as after
    from rows from (
      jsonb_to_recordset(snap -> 'links') as ("in" text, id uuid, before text, after text)
    ) with ordinality as e ("in", id, before, after, at)
    where e."in" = 'files'
    order by e.id, e.at
  ) l
  where x.id = l.id and x.workspace_id = workspace and md5(x.body) = l.after;
end;
$$;

revoke execute on function public.undo_merge(uuid) from public, anon;
grant execute on function public.undo_merge(uuid) to authenticated;
