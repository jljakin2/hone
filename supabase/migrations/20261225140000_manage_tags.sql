-- Managing tags (decision 0044): a tag can be renamed, merged into another and
-- deleted, with an undo for the delete. Each is one function, so it happens
-- whole or not at all. They run as the caller, so row-level security still
-- decides what they reach; each also says outright that the caller is a member,
-- and takes one lock for the workspace's tags, so two changes at once (two
-- tabs, or a merge and a rename) happen one after the other.
--
-- A tag that came from a vault has a tag file in vault_texts, and an export
-- writes that file back. A vault names a tag by its file, and a note carries
-- the tag by linking to the file, so the file and the links follow the tag, as
-- they do when a file is renamed in Obsidian: a rename renames the file and
-- the links to it; a merge points the links at the file of the tag merged
-- into, or hands that tag the file when it has none; and a merge or a delete
-- drops a file with no text. A file with text in it is never dropped: it
-- stays, tied to no tag. Nothing else in a note's text is touched.

grant update (name), delete on public.tags to authenticated;
grant update (source_path, title, body, tag_id) on public.vault_texts to authenticated;

create policy "members rename their workspace's tags"
  on public.tags for update
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  )
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members delete their workspace's tags"
  on public.tags for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's vault texts"
  on public.vault_texts for update
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  )
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Every tag the caller can see, with how many items carry it and the vault
-- file it came from, if any. One read for the Tags page.
create function public.tags_with_counts()
returns table (id uuid, name text, items bigint, file_path text, file_has_text boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    t.id,
    t.name,
    (select count(*) from public.note_tags nt where nt.tag_id = t.id and nt.workspace_id = t.workspace_id),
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

-- How many items carry both tags: what a merge will not count twice.
create function public.tags_in_common(p_source uuid, p_target uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
  from public.note_tags a
  join public.note_tags b on b.note_id = a.note_id and b.tag_id = p_target
  where a.tag_id = p_source;
$$;

-- The helpers below sit in a schema the API does not expose, so only the
-- functions in this file call them. They run as the caller.
create schema tag_files;
revoke all on schema tag_files from public, anon;
grant usage on schema tag_files to authenticated;

-- Where a tag's file goes when the tag is called p_name: the same folder, the
-- new name, the ending it had. Null when the name cannot be a file's name.
create function tag_files.moved_path(p_path text, p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '[/\\:*?"<>|\[\]#^[:cntrl:]]' or p_name ~ '^\.' or p_name ~ '[.\s]$' then null
    else regexp_replace(p_path, '[^/]*$', '') || p_name || coalesce(substring(p_path from '(\.[Mm][Dd])$'), '')
  end;
$$;

-- A note's text with every [[link]] to the file at p_old pointing at p_new
-- instead, and a [[link|#old]] shown as the new tag. A link is matched by the
-- file's name, with or without its folder or ".md", in any case. When another
-- file shares the name (p_alone is false), only links that give the whole
-- folder are changed.
create function tag_files.relinked(p_body text, p_old text, p_new text, p_alone boolean)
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
  -- A link that gives a folder: any, when no other file has the name; else this file's own.
  folder text := case
    when p_alone then '((?:[^\]|#\n]*/))'
    when old_dir <> '' then '(' || regexp_replace(old_dir, special, '\\\1', 'g') || ')'
  end;
  folder_out text := case when old_dir = new_dir then '\1' else replace(new_dir, '\', '\\') end;
  -- After the name: ".md", then a heading or the words shown, up to the closing brackets.
  rest constant text := '(\.md)?\s*([#|][^\]\n]*)?\]\]';
  shown text := '(\.md)?\s*\|\s*#' || name || '\s*\]\]';
  body text := p_body;
begin
  if folder is not null then
    body := regexp_replace(body, '\[\[\s*' || folder || name || shown, '[[' || folder_out || new_name_out || '\2|#' || new_name_out || ']]', 'gi');
    body := regexp_replace(body, '\[\[\s*' || folder || name || rest, '[[' || folder_out || new_name_out || '\2\3]]', 'gi');
  end if;
  if p_alone then
    body := regexp_replace(body, '\[\[\s*' || name || shown, '[[' || new_name_out || '\1|#' || new_name_out || ']]', 'gi');
    body := regexp_replace(body, '\[\[\s*' || name || rest, '[[' || new_name_out || '\1\2]]', 'gi');
  end if;
  return body;
end;
$$;

-- Points every link to the file that was at p_old at p_new, in the workspace's
-- notes and in its other tag files and templates.
create function tag_files.relink(p_workspace uuid, p_file uuid, p_old text, p_new text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  old_name text := lower(regexp_replace(substring(p_old from '[^/]*$'), '\.[Mm][Dd]$', ''));
  alone boolean;
begin
  if p_old = p_new then
    return;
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

  update public.notes n
  set body = tag_files.relinked(n.body, p_old, p_new, alone)
  where n.workspace_id = p_workspace
    and position('[[' in n.body) > 0
    and tag_files.relinked(n.body, p_old, p_new, alone) <> n.body;

  update public.vault_texts x
  set body = tag_files.relinked(x.body, p_old, p_new, alone)
  where x.workspace_id = p_workspace
    and position('[[' in x.body) > 0
    and tag_files.relinked(x.body, p_old, p_new, alone) <> x.body;
end;
$$;

revoke execute on function tag_files.moved_path(text, text) from public, anon;
revoke execute on function tag_files.relinked(text, text, text, boolean) from public, anon;
revoke execute on function tag_files.relink(uuid, uuid, text, text) from public, anon;
grant execute on function tag_files.moved_path(text, text) to authenticated;
grant execute on function tag_files.relinked(text, text, text, boolean) to authenticated;
grant execute on function tag_files.relink(uuid, uuid, text, text) to authenticated;

-- Renames a tag, and the vault file it came from with it. 23505 when another
-- tag has the name; HT001 when the tag has a file and the name cannot be a
-- file's name; HT002 when another file is already at that path.
create function public.rename_tag(p_tag uuid, p_name text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  new_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  file record;
  old_base text;
  new_path text;
  renamed text;
begin
  select t.workspace_id into workspace from public.tags t where t.id = p_tag;
  if workspace is null or not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tags:' || workspace::text, 0));

  -- It may have gone while this waited.
  if not exists (select 1 from public.tags t where t.id = p_tag) then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;
  if char_length(new_name) not between 1 and 60 then
    raise exception 'A tag needs a name of 60 characters or fewer.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.tags o
    where o.workspace_id = workspace and lower(o.name) = lower(new_name) and o.id <> p_tag
  ) then
    raise exception 'Another tag has that name.' using errcode = '23505';
  end if;

  for file in
    select x.id, x.source_path, x.title, x.frontmatter from public.vault_texts x
    where x.tag_id = p_tag and x.workspace_id = workspace
    order by x.source_path
  loop
    new_path := tag_files.moved_path(file.source_path, new_name);
    if new_path is null then
      raise exception 'That name cannot be a file''s name.' using errcode = 'HT001';
    end if;
    if new_path = file.source_path then
      continue;
    end if;
    if exists (
      select 1 from public.vault_texts o
      where o.workspace_id = workspace and lower(o.source_path) = lower(new_path) and o.id <> file.id
    ) or exists (
      select 1 from public.notes n
      where n.workspace_id = workspace and lower(n.source_path) = lower(new_path)
    ) then
      raise exception 'Another file in the vault has that name.' using errcode = 'HT002';
    end if;

    old_base := regexp_replace(substring(file.source_path from '[^/]*$'), '\.[Mm][Dd]$', '');
    update public.vault_texts x
    set
      source_path = new_path,
      -- A title the file's name gave it follows the name; one its frontmatter set stays.
      title = case
        when x.title = old_base and (x.frontmatter is null or x.frontmatter !~ '(^|\n)title:') then new_name
        else x.title
      end
    where x.id = file.id;
    perform tag_files.relink(workspace, file.id, file.source_path, new_path);
    renamed := coalesce(renamed, new_path);
  end loop;

  update public.tags t set name = new_name where t.id = p_tag;
  return jsonb_build_object('id', p_tag, 'name', new_name, 'file', renamed);
end;
$$;

-- Merges one tag into another: every item that carried the first carries the
-- second, once, and the first is gone. Says how many items moved, how many
-- carried both already, how many the second is on now, and what became of the
-- first tag's vault file.
create function public.merge_tags(p_source uuid, p_target uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  target_name text;
  target_path text;
  file record;
  new_path text;
  moved integer;
  carried integer;
  total integer;
  file_went text;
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
  if target_name is null or not exists (select 1 from public.tags t where t.id = p_source) then
    raise exception 'No such tag.' using errcode = 'P0002';
  end if;

  select count(*) into carried from public.note_tags nt where nt.tag_id = p_source;

  insert into public.note_tags (note_id, tag_id, workspace_id, created_at)
  select nt.note_id, p_target, workspace, nt.created_at
  from public.note_tags nt
  where nt.tag_id = p_source
  on conflict (note_id, tag_id) do nothing;
  get diagnostics moved = row_count;

  -- The file of the tag merged into, if it has one: links are pointed at it.
  select x.source_path into target_path
  from public.vault_texts x
  where x.tag_id = p_target and x.workspace_id = workspace
  order by x.source_path
  limit 1;

  for file in
    select x.id, x.source_path, x.title, x.frontmatter, btrim(x.body) <> '' as has_text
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
      perform tag_files.relink(workspace, file.id, file.source_path, new_path);
      target_path := new_path;
      file_went := coalesce(file_went, 'renamed');
      continue;
    end if;

    if target_path is not null then
      perform tag_files.relink(workspace, file.id, file.source_path, target_path);
    end if;
    if file.has_text then
      -- Text is never dropped. The file stays, tied to no tag.
      update public.vault_texts x set tag_id = null where x.id = file.id;
      file_went := 'kept';
    else
      delete from public.vault_texts x where x.id = file.id;
      file_went := coalesce(file_went, 'dropped');
    end if;
  end loop;

  delete from public.tags t where t.id = p_source;

  select count(*) into total from public.note_tags nt where nt.tag_id = p_target;
  return jsonb_build_object(
    'moved', moved,
    'already', carried - moved,
    'items', total,
    'file', file_went
  );
end;
$$;

-- Deletes a tag in one step and hands back everything that went with it, for
-- restore_tag. Its vault file goes too when it has no text; one with text in
-- it stays, tied to no tag. Links to the file are left as they are written.
create function public.delete_tag(p_tag uuid)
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

-- Puts back a tag delete_tag took: the tag, its place on every item that is
-- still here, and its vault file. A tag already back is left as it is. 23505
-- when another tag has taken the name since.
create function public.restore_tag(snapshot jsonb)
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

revoke execute on function public.tags_with_counts() from public, anon;
revoke execute on function public.tags_in_common(uuid, uuid) from public, anon;
revoke execute on function public.rename_tag(uuid, text) from public, anon;
revoke execute on function public.merge_tags(uuid, uuid) from public, anon;
revoke execute on function public.delete_tag(uuid) from public, anon;
revoke execute on function public.restore_tag(jsonb) from public, anon;
grant execute on function public.tags_with_counts() to authenticated;
grant execute on function public.tags_in_common(uuid, uuid) to authenticated;
grant execute on function public.rename_tag(uuid, text) to authenticated;
grant execute on function public.merge_tags(uuid, uuid) to authenticated;
grant execute on function public.delete_tag(uuid) to authenticated;
grant execute on function public.restore_tag(jsonb) to authenticated;
