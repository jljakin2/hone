-- Bringing in a vault. Each imported note keeps the path it had in the vault,
-- so a second import of the same folder adds nothing it already brought in,
-- and an export can write the note back where it came from.

alter table public.notes
  add column source_path text check (char_length(source_path) between 1 and 1000),
  -- The note's YAML frontmatter, as written, without its --- lines. Kept so an
  -- export loses nothing; the app does not show it.
  add column frontmatter text check (char_length(frontmatter) <= 100000),
  -- Notes made in the app have no path; nulls never clash.
  add constraint notes_workspace_id_source_path_key unique (workspace_id, source_path);

-- The update grant from 20261214151849 stays as it is: members cannot change
-- where a note came from.

-- Both functions run as the caller, so row-level security decides, as for
-- every other write: a person can only import into a workspace they belong to.

-- Adds one batch of notes, their tags and which notes carry which tags, in one
-- transaction. Notes whose path is already in the workspace are left exactly
-- as they are. Returns how many notes and tags were added.
create function public.import_vault_notes(p_workspace_id uuid, p_notes jsonb)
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
  from jsonb_array_elements(p_notes) note
  cross join jsonb_array_elements_text(note -> 'tags') tag(name)
  -- A note that is already here keeps its tags, so its tags are not needed.
  where not exists (
    select 1 from public.notes
    where notes.workspace_id = p_workspace_id and notes.source_path = note ->> 'path'
  )
  order by lower(btrim(tag.name))
  on conflict (workspace_id, (lower(name))) do nothing;
  get diagnostics tags_added = row_count;

  with added as (
    insert into public.notes (workspace_id, title, body, kind, in_inbox, source_path, frontmatter)
    select
      p_workspace_id,
      note ->> 'title',
      coalesce(note ->> 'body', ''),
      note ->> 'kind',
      false,
      note ->> 'path',
      note ->> 'frontmatter'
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

-- Links pairs of imported notes, named by their vault paths. Each pair is
-- stored once, smaller id first. Returns how many links were added.
create function public.import_vault_links(p_workspace_id uuid, p_links jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  links_added integer;
begin
  insert into public.note_links (note_a, note_b, workspace_id)
  select distinct least(one.id, other.id), greatest(one.id, other.id), p_workspace_id
  from jsonb_array_elements(p_links) pair
  join public.notes one on one.workspace_id = p_workspace_id and one.source_path = pair ->> 0
  join public.notes other on other.workspace_id = p_workspace_id and other.source_path = pair ->> 1
  where one.id <> other.id
  on conflict do nothing;
  get diagnostics links_added = row_count;
  return links_added;
end;
$$;

revoke execute on function public.import_vault_notes(uuid, jsonb) from public, anon;
revoke execute on function public.import_vault_links(uuid, jsonb) from public, anon;
grant execute on function public.import_vault_notes(uuid, jsonb) to authenticated;
grant execute on function public.import_vault_links(uuid, jsonb) to authenticated;
