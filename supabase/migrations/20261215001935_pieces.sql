-- Pieces: what a writer makes from their notes. A piece has a working claim,
-- the writer's loose ideas in their order, and the notes gathered for it.
-- Every row belongs to a workspace, reached only through membership.

create table public.pieces (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- A first guess. It may be empty while the writer has none yet.
  claim text not null default '' check (char_length(claim) <= 500),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Lets ideas and gathered notes check that they share the piece's workspace.
  unique (id, workspace_id)
);

create index pieces_workspace_id_updated_at_idx on public.pieces (workspace_id, updated_at desc);
create index pieces_created_by_idx on public.pieces (created_by);

create table public.piece_ideas (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null,
  workspace_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  position integer not null,
  created_at timestamptz not null default now(),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade
);

create index piece_ideas_piece_id_workspace_id_position_idx on public.piece_ideas (piece_id, workspace_id, position);
create index piece_ideas_workspace_id_idx on public.piece_ideas (workspace_id);

create table public.piece_notes (
  piece_id uuid not null,
  note_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (piece_id, note_id),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade
);

create index piece_notes_piece_id_workspace_id_idx on public.piece_notes (piece_id, workspace_id);
create index piece_notes_note_id_workspace_id_idx on public.piece_notes (note_id, workspace_id);
create index piece_notes_workspace_id_idx on public.piece_notes (workspace_id);

alter table public.pieces enable row level security;
alter table public.piece_ideas enable row level security;
alter table public.piece_notes enable row level security;

revoke all on public.pieces, public.piece_ideas, public.piece_notes from anon, authenticated;
-- A member changes a piece's claim, never who started it or where it lives.
grant select, insert on public.pieces to authenticated;
grant update (claim, updated_at) on public.pieces to authenticated;
grant select, insert, delete on public.piece_ideas to authenticated;
grant update (body, position) on public.piece_ideas to authenticated;
grant select, insert on public.piece_notes to authenticated;

create policy "members read their workspace's pieces"
  on public.pieces for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members start pieces in their workspace"
  on public.pieces for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's pieces"
  on public.pieces for update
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

create policy "members read their workspace's ideas"
  on public.piece_ideas for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add ideas in their workspace"
  on public.piece_ideas for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's ideas"
  on public.piece_ideas for update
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

create policy "members remove their workspace's ideas"
  on public.piece_ideas for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's gathered notes"
  on public.piece_notes for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members gather notes in their workspace"
  on public.piece_notes for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );
