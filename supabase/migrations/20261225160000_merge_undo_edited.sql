-- Three things about a merge and its undo (decision 0044).
--
-- An undo no longer leaves a note that was edited after the merge pointing at
-- the wrong tag in silence: the links the merge changed are put back one by
-- one where the edit left them alone, and undo_merge names the notes where it
-- could not.
--
-- Inline code written with two or more backticks is left alone, as inline
-- code with one already was.
--
-- What a merge keeps for its undo is note text, so it goes by the clock: ten
-- minutes on, it is refused, and it is cleared whenever the Tags page loads.

-- A note's whole text with its links to the file at p_old pointing at p_new.
-- Code blocks and inline code are left as they are. Inline code runs from a
-- row of backticks to the next row of the same length on the line.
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
  done text;
  tail text;
  ticks integer;
  run integer;
  at integer;
  scan integer;
  closes integer;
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
      at := position('`' in line);
      exit when at = 0;
      ticks := length((regexp_match(substr(line, at), '^`+'))[1]);
      done := done || tag_files.relinked_span(left(line, at - 1), p_old, p_new, p_alone) || repeat('`', ticks);
      tail := substr(line, at + ticks);
      -- The next row of exactly as many backticks closes the code.
      closes := 0;
      scan := 1;
      loop
        at := position('`' in substr(tail, scan));
        exit when at = 0;
        run := length((regexp_match(substr(tail, scan + at - 1), '^`+'))[1]);
        if run = ticks then
          closes := scan + at - 1;
          exit;
        end if;
        scan := scan + at - 1 + run;
      end loop;
      if closes = 0 then
        -- Never closed: the backticks are only text.
        line := tail;
      else
        done := done || left(tail, closes - 1 + ticks);
        line := substr(tail, closes + ticks);
      end if;
    end loop;
    lines[i] := done || tag_files.relinked_span(line, p_old, p_new, p_alone);
  end loop;
  return array_to_string(lines, E'\n');
end;
$$;

-- The same as before, and each text it changed is also handed back as it
-- became ("text"), so an undo can tell the merge's links from the writer's
-- later edits.
create or replace function tag_files.relink(p_workspace uuid, p_file uuid, p_old text, p_new text)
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
    returning n.id, hit.before, hit.after
  )
  select coalesce(jsonb_agg(jsonb_build_object('in', 'notes', 'id', d.id, 'before', d.before, 'after', md5(d.after), 'text', d.after)), '[]'::jsonb)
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
    returning x.id, hit.before, hit.after
  )
  select coalesce(jsonb_agg(jsonb_build_object('in', 'files', 'id', d.id, 'before', d.before, 'after', md5(d.after), 'text', d.after)), '[]'::jsonb)
  into in_files
  from done d;

  return in_notes || in_files;
end;
$$;

-- A text that a merge rewrote from p_before to p_after and that has been
-- edited since, with the merge's links put back where the edit left them
-- alone. A link is put back only when the text still holds that link as many
-- times as the merge left it; otherwise it stays, and "whole" is false.
create function tag_files.unlinked(p_body text, p_before text, p_after text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  link constant text := '\[\[[^\]\n]*\]\]';
  was text[] := array(select m.hit[1] from regexp_matches(p_before, link, 'g') with ordinality as m (hit, at) order by m.at);
  became text[] := array(select m.hit[1] from regexp_matches(p_after, link, 'g') with ordinality as m (hit, at) order by m.at);
  now_links text[] := array(select m.hit[1] from regexp_matches(p_body, link, 'g') with ordinality as m (hit, at) order by m.at);
  between text[] := regexp_split_to_array(p_body, link);
  put text[] := array_fill(null::text, array[greatest(cardinality(now_links), 1)]);
  whole boolean := true;
  nth integer;
  seen integer;
  body text;
  k integer;
  j integer;
begin
  if cardinality(was) <> cardinality(became) then
    return jsonb_build_object('body', p_body, 'whole', false);
  end if;
  for k in 1 .. cardinality(became) loop
    continue when became[k] = was[k];
    if (select count(*) from unnest(now_links) as c (link) where c.link = became[k])
      <> (select count(*) from unnest(became) as b (link) where b.link = became[k]) then
      whole := false;
      continue;
    end if;
    -- Which of the links that read this way the merge made, counting from the top.
    select count(*) into nth from unnest(became[1:k]) as b (link) where b.link = became[k];
    seen := 0;
    for j in 1 .. cardinality(now_links) loop
      if now_links[j] = became[k] then
        seen := seen + 1;
        if seen = nth then
          put[j] := was[k];
          exit;
        end if;
      end if;
    end loop;
  end loop;

  body := between[1];
  for j in 1 .. cardinality(now_links) loop
    body := body || coalesce(put[j], now_links[j]) || between[j + 1];
  end loop;
  return jsonb_build_object('body', body, 'whole', whole);
end;
$$;

revoke execute on function tag_files.unlinked(text, text, text) from public, anon;
grant execute on function tag_files.unlinked(text, text, text) to authenticated;

-- The Tags page reads its list here, so this is where what merges kept for
-- their undos is cleared once it is ten minutes old. Row-level security keeps
-- the clearing to the caller's own workspaces.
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

-- Takes a merge back, as before, within ten minutes of it. A text edited
-- since the merge has the merge's links put back where the edit left them
-- alone. Hands back {"kept": [{"in", "id", "title"}]}: the texts where a link
-- the merge changed could not be put back, so they still point at the tag
-- that was merged into.
drop function public.undo_merge(uuid);

create function public.undo_merge(p_undo uuid)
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

revoke execute on function public.undo_merge(uuid) from public, anon;
grant execute on function public.undo_merge(uuid) to authenticated;
