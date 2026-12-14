-- Links between notes. A link has no direction and no type, so each pair is
-- stored once, with the smaller note id first. Both notes share the link's
-- workspace, and a person reaches a link only through their membership.

create table public.note_links (
  note_a uuid not null,
  note_b uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (note_a, note_b),
  -- Also refuses a note linked to itself.
  constraint note_links_ordered check (note_a < note_b),
  foreign key (note_a, workspace_id) references public.notes (id, workspace_id) on delete cascade,
  foreign key (note_b, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index note_links_workspace_id_idx on public.note_links (workspace_id);
create index note_links_note_a_workspace_id_idx on public.note_links (note_a, workspace_id);
create index note_links_note_b_workspace_id_idx on public.note_links (note_b, workspace_id);

alter table public.note_links enable row level security;

revoke all on public.note_links from anon, authenticated;
grant select, insert, delete on public.note_links to authenticated;

create policy "members read their workspace's links"
  on public.note_links for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members link notes in their workspace"
  on public.note_links for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members unlink notes in their workspace"
  on public.note_links for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );
