-- Read first (decision 0046). A file from the owner's vault names its source
-- in a closing "Source" section, which the import did not read: 284 of his
-- primitives have one and none had a source. The import reads it now, and
-- matches a written source to the one source it clearly names. Notes already
-- here are read again by the same code, through the sort that runs by itself
-- when a page opens (decision 0043): the vault notes with no source of the
-- workspace's own yet, and either a source as words or a "Source" heading in
-- their text, wait to be sorted once more. The sort changes no title or body,
-- keeps a kind, tag or source set by hand, and is one step, all or nothing.
--
-- The sort itself is as in 20261225090000_sort_without_asking.sql, with one
-- difference: the graph's kept places are cleared only when tag files were
-- found among the notes, which is what made those places wrong. Reading
-- sources again moves nothing on the graph.
create or replace function public.sort_vault_notes(p_workspace_id uuid, p_sort jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  kept uuid[];
  moving uuid[];
  tag_files uuid[];
  waiting boolean;
begin
  -- Said outright, so a call for someone else's workspace fails and is not quietly empty.
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;

  -- One sort of a workspace at a time. A second waits here for the first to
  -- finish, then reads the notes as the first left them and finds none to sort.
  perform pg_advisory_xact_lock(hashtextextended('sort_vault_notes:' || p_workspace_id::text, 0));

  select exists (
    select 1 from public.notes n
    where n.workspace_id = p_workspace_id and n.source_path is not null and n.sorted_at is null
  ) into waiting;
  if not waiting then
    return '[]'::jsonb;
  end if;

  insert into public.tags (workspace_id, name)
  select distinct on (lower(btrim(tag.name))) p_workspace_id, btrim(tag.name)
  from jsonb_array_elements_text(p_sort -> 'tags') with ordinality tag(name, at)
  order by lower(btrim(tag.name)), tag.at
  on conflict (workspace_id, (lower(name))) do nothing;

  select
    coalesce(array_agg(n.id) filter (where held.is), '{}'),
    coalesce(array_agg(n.id) filter (where not held.is), '{}')
  into kept, moving
  from jsonb_array_elements(p_sort -> 'texts') item
  join public.notes n on n.id = (item ->> 'id')::uuid and n.workspace_id = p_workspace_id and n.sorted_at is null
  cross join lateral (
    select exists (select 1 from public.piece_notes p where p.note_id = n.id)
      or exists (select 1 from public.note_images i where i.note_id = n.id)
      or exists (
        select 1 from public.vault_texts x where x.workspace_id = p_workspace_id and x.source_path = n.source_path
      )
      or n.kind is distinct from item ->> 'was'
      or (n.source is not null and n.source is distinct from item ->> 'source')
      or (n.source_page is not null and n.source_page is distinct from item ->> 'page')
      or exists (
        select 1 from public.note_tags nt join public.tags g on g.id = nt.tag_id
        where nt.note_id = n.id
          and lower(g.name) not in (select lower(name) from jsonb_array_elements_text(item -> 'tags') given(name))
      )
      -- A link to a tag file becomes a tag, so only a template can lose one.
      or (item ->> 'shelf' = 'template' and exists (
        select 1 from (
          select l.note_b as other from public.note_links l where l.note_a = n.id
          union all
          select l.note_a from public.note_links l where l.note_b = n.id
        ) tied
        where not (item -> 'links') ? tied.other::text
      )) as is
  ) held;

  select coalesce(array_agg((item ->> 'id')::uuid), '{}') into tag_files
  from jsonb_array_elements(p_sort -> 'texts') item
  where item ->> 'tag' is not null and (item ->> 'id')::uuid = any (kept || moving);

  -- A link to a tag file is a tag on the note at its other end, and no longer a
  -- link. Each side is looked up by its own index: a vault has thousands.
  with taken as (
    delete from public.note_links l
    where l.workspace_id = p_workspace_id and (l.note_a = any (tag_files) or l.note_b = any (tag_files))
    returning l.note_a, l.note_b
  ),
  tied as (
    select note_a as file, note_b as note from taken
    union all
    select note_b, note_a from taken
  )
  insert into public.note_tags (note_id, tag_id, workspace_id)
  select distinct tied.note, t.id, p_workspace_id
  from tied
  join jsonb_array_elements(p_sort -> 'texts') item on (item ->> 'id')::uuid = tied.file
  join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(item ->> 'tag'))
  where tied.file = any (tag_files) and tied.note <> all (moving)
  on conflict do nothing;

  insert into public.vault_texts (workspace_id, source_path, shelf, title, body, frontmatter, tag_id, created_at)
  select p_workspace_id, n.source_path, item ->> 'shelf', n.title, n.body, n.frontmatter, t.id, n.created_at
  from jsonb_array_elements(p_sort -> 'texts') item
  join public.notes n on n.id = (item ->> 'id')::uuid
  left join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(item ->> 'tag'))
  where n.id = any (moving);

  delete from public.notes n where n.workspace_id = p_workspace_id and n.id = any (moving);
  -- One that stays a note is not a primitive: it waits in the inbox to be filed.
  update public.notes n set sorted_at = now(), in_inbox = true where n.workspace_id = p_workspace_id and n.id = any (kept);

  with sorted as (
    update public.notes n
    set kind = item ->> 'kind',
      in_inbox = (item ->> 'inInbox')::boolean,
      source_type = item ->> 'sourceType',
      source = item ->> 'source',
      source_id = coalesce((item ->> 'sourceId')::uuid, n.source_id),
      sorted_at = now()
    from jsonb_array_elements(p_sort -> 'notes') item
    where n.id = (item ->> 'id')::uuid
      and n.workspace_id = p_workspace_id
      and n.sorted_at is null
      and n.kind is not distinct from item ->> 'was'
      and n.source is not distinct from item ->> 'sourceWas'
    returning n.id, item -> 'tags' as tags
  )
  insert into public.note_tags (note_id, tag_id, workspace_id)
  select distinct sorted.id, t.id, p_workspace_id
  from sorted
  cross join jsonb_array_elements_text(sorted.tags) tag(name)
  join public.tags t on t.workspace_id = p_workspace_id and lower(t.name) = lower(btrim(tag.name))
  on conflict do nothing;

  update public.notes n
  set source_id = s.id
  from jsonb_array_elements(p_sort -> 'sources') item
  join public.notes s
    on s.id = (item ->> 1)::uuid and s.workspace_id = p_workspace_id and s.kind = 'source'
  where n.id = (item ->> 0)::uuid
    and n.workspace_id = p_workspace_id
    and n.source_id is null
    and n.source is not null
    and n.id <> s.id;

  -- Where the graph's items sat was worked out with every tag file a node. A
  -- sort that found no tag file among the notes leaves the graph where it was.
  if cardinality(kept) + cardinality(moving) > 0 then
    delete from public.map_places p where p.workspace_id = p_workspace_id;
  end if;

  return to_jsonb(kept);
end;
$$;

update public.notes n
set sorted_at = null
where n.source_path is not null
  and n.sorted_at is not null
  and n.in_inbox = false
  and n.kind is distinct from 'source'
  and n.source_id is null
  -- A capture, tag file or template the writer has filed keeps the place they gave it.
  and n.source_path !~* '^[^[:alpha:]/]*(inbox|tags|templates)[[:space:]]*/'
  and (n.source is not null or n.body ~* '(^|\n)#{1,6}[^\n]*sources?[^\n]*(\n|$)');
