-- The graph is alive (decision 0041): its items settle by forces each time one
-- is dragged, and where they come to rest is kept, so the graph opens as it
-- was left. A place can now move. Nothing kept so far is cleared: the graph
-- settles from wherever its items were.

grant update (x, y) on public.map_places to authenticated;

create policy "members move items on their workspace's map"
  on public.map_places for update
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

-- Saves places one writer at a time. An item with no place is given the one
-- sent; an item that has one is moved to the one sent. A place sent for a note
-- or an atomic essay that is not in the workspace, or has gone, is dropped.
-- The graph is no longer cleared and laid out again when most of it is new.
create or replace function public.save_map_places(p_workspace_id uuid, p_places jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Said outright, so a call for someone else's workspace fails and is not quietly empty.
  if not exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace_id and m.user_id = (select auth.uid())
  ) then
    raise exception 'not a member of this workspace' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('map_places:' || p_workspace_id::text, 0));

  insert into public.map_places (workspace_id, note_id, piece_id, x, y)
  select p_workspace_id, sent.note_id, sent.piece_id, sent.x, sent.y
  from jsonb_to_recordset(p_places) as sent(note_id uuid, piece_id uuid, x real, y real)
  where num_nonnulls(sent.note_id, sent.piece_id) = 1
    and (
      exists (select 1 from public.notes n where n.id = sent.note_id and n.workspace_id = p_workspace_id)
      or exists (select 1 from public.pieces p where p.id = sent.piece_id and p.workspace_id = p_workspace_id)
    )
  on conflict do nothing;

  update public.map_places as placed
  set x = sent.x, y = sent.y
  from jsonb_to_recordset(p_places) as sent(note_id uuid, x real, y real)
  where placed.workspace_id = p_workspace_id
    and placed.note_id = sent.note_id
    and (placed.x, placed.y) is distinct from (sent.x, sent.y);

  update public.map_places as placed
  set x = sent.x, y = sent.y
  from jsonb_to_recordset(p_places) as sent(piece_id uuid, x real, y real)
  where placed.workspace_id = p_workspace_id
    and placed.piece_id = sent.piece_id
    and (placed.x, placed.y) is distinct from (sent.x, sent.y);
end;
$$;
