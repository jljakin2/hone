-- The graph is a map (decision 0041): where each source, primitive and atomic
-- essay sits is worked out once and kept here, so the map is the same every
-- time it opens. A place goes when its note or piece goes.

create table public.map_places (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- One of the two: a note, or an atomic essay written in Hone.
  note_id uuid unique,
  piece_id uuid unique,
  -- The tag whose region it sits in; null in the region for items that share no tag.
  region_tag_id uuid,
  x real not null check (x between -100000 and 100000),
  y real not null check (y between -100000 and 100000),
  created_at timestamptz not null default now(),
  constraint map_places_one_item check (num_nonnulls(note_id, piece_id) = 1),
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade,
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  foreign key (region_tag_id, workspace_id) references public.tags (id, workspace_id) on delete set null (region_tag_id)
);

create index map_places_workspace_id_idx on public.map_places (workspace_id);
create index map_places_region_tag_id_workspace_id_idx on public.map_places (region_tag_id, workspace_id);

alter table public.map_places enable row level security;

-- No update: a place never moves. Laying the map out again removes and adds.
revoke all on public.map_places from anon, authenticated;
grant select, insert, delete on public.map_places to authenticated;

create policy "members read their workspace's map"
  on public.map_places for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members place items on their workspace's map"
  on public.map_places for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members clear their workspace's map"
  on public.map_places for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Saves places one writer at a time, so two tabs opening the map together
-- leave one map. An item that has a place keeps it. Only when more items are
-- new than placed, as after a vault is brought in, is the map cleared and laid
-- out again from the places sent.
create function public.save_map_places(p_workspace_id uuid, p_places jsonb)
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

  insert into public.map_places (workspace_id, note_id, piece_id, region_tag_id, x, y)
  select p_workspace_id, sent.note_id, sent.piece_id, sent.region_tag_id, sent.x, sent.y
  from jsonb_to_recordset(p_places) as sent(note_id uuid, piece_id uuid, region_tag_id uuid, x real, y real)
  on conflict do nothing;
end;
$$;

revoke execute on function public.save_map_places(uuid, jsonb) from public, anon;
grant execute on function public.save_map_places(uuid, jsonb) to authenticated;
