-- The graph is a board (decision 0041): tags no longer make regions, so a place
-- is only where an item sits. The places kept so far were for the map of
-- regions and are cleared; each board is laid out again when it next opens.

delete from public.map_places;

-- Its index and its foreign key to tags go with it.
alter table public.map_places drop column region_tag_id;

create or replace function public.save_map_places(p_workspace_id uuid, p_places jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  placed integer;
  unplaced integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('map_places:' || p_workspace_id::text, 0));

  select count(*) into placed from public.map_places where workspace_id = p_workspace_id;
  select count(*) into unplaced
  from jsonb_to_recordset(p_places) as sent(note_id uuid, piece_id uuid)
  where not exists (
    select 1 from public.map_places p
    where p.workspace_id = p_workspace_id
      and (p.note_id = sent.note_id or p.piece_id = sent.piece_id)
  );

  if unplaced > placed then
    delete from public.map_places where workspace_id = p_workspace_id;
  end if;

  insert into public.map_places (workspace_id, note_id, piece_id, x, y)
  select p_workspace_id, sent.note_id, sent.piece_id, sent.x, sent.y
  from jsonb_to_recordset(p_places) as sent(note_id uuid, piece_id uuid, x real, y real)
  on conflict do nothing;
end;
$$;
