-- A tag written in two spellings, such as #MixedCase and #mixedcase, is one
-- tag. The import now names it by the first spelling met, in the order the
-- notes are sent, as the preview and the export's difference list predict.
-- Before, Postgres could keep either spelling.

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
