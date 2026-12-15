-- Arrange: the piece's whiteboard. An idea or gathered note with a row in
-- board_cards sits on the board at x, y; one without waits in the tray.
-- Arrows join two cards of the same piece. The order for writing is read from
-- the arrows in the app; nothing here orders anything.

-- Lets a card check that its idea belongs to the same piece and workspace.
alter table public.piece_ideas add constraint piece_ideas_id_piece_id_workspace_id_key unique (id, piece_id, workspace_id);

create table public.board_cards (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null,
  workspace_id uuid not null,
  idea_id uuid,
  note_id uuid,
  x double precision not null check (x between -100000 and 100000),
  y double precision not null check (y between -100000 and 100000),
  created_at timestamptz not null default now(),
  -- A card is one idea or one gathered note, never both.
  check (num_nonnulls(idea_id, note_id) = 1),
  unique (piece_id, idea_id),
  unique (piece_id, note_id),
  -- Lets arrows check that both ends are cards of one piece.
  unique (id, piece_id, workspace_id),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  -- Deleting the idea, or taking the note out of the piece, takes the card off the board.
  foreign key (idea_id, piece_id, workspace_id) references public.piece_ideas (id, piece_id, workspace_id) on delete cascade,
  foreign key (piece_id, note_id) references public.piece_notes (piece_id, note_id) on delete cascade
);

create index board_cards_piece_id_workspace_id_idx on public.board_cards (piece_id, workspace_id);
create index board_cards_workspace_id_idx on public.board_cards (workspace_id);
create index board_cards_idea_id_idx on public.board_cards (idea_id, piece_id, workspace_id);

create table public.board_arrows (
  id uuid primary key default gen_random_uuid(),
  piece_id uuid not null,
  workspace_id uuid not null,
  from_card uuid not null,
  to_card uuid not null,
  created_at timestamptz not null default now(),
  check (from_card <> to_card),
  unique (piece_id, from_card, to_card),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  -- A card going back to the tray takes its arrows with it.
  foreign key (from_card, piece_id, workspace_id) references public.board_cards (id, piece_id, workspace_id) on delete cascade,
  foreign key (to_card, piece_id, workspace_id) references public.board_cards (id, piece_id, workspace_id) on delete cascade
);

create index board_arrows_from_card_idx on public.board_arrows (from_card, piece_id, workspace_id);
create index board_arrows_to_card_idx on public.board_arrows (to_card, piece_id, workspace_id);
create index board_arrows_workspace_id_idx on public.board_arrows (workspace_id);

alter table public.board_cards enable row level security;
alter table public.board_arrows enable row level security;

revoke all on public.board_cards, public.board_arrows from anon, authenticated;
-- A member moves a card, never what it is or where it lives.
grant select, insert, delete on public.board_cards to authenticated;
grant update (x, y) on public.board_cards to authenticated;
grant select, insert, delete on public.board_arrows to authenticated;

create policy "members read their workspace's board cards"
  on public.board_cards for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members place cards in their workspace"
  on public.board_cards for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members move their workspace's board cards"
  on public.board_cards for update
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

create policy "members take their workspace's cards off the board"
  on public.board_cards for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's arrows"
  on public.board_arrows for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members draw arrows in their workspace"
  on public.board_arrows for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members remove their workspace's arrows"
  on public.board_arrows for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Placing, moving or taking a card off the board, and drawing or removing an
-- arrow, is work on the piece, so it moves up the list. Cascades from deleting
-- an idea, a note or a piece are not.
create trigger board_cards_touch_piece
  after insert or update or delete on public.board_cards
  for each row
  when (pg_trigger_depth() = 0)
  execute function private.touch_piece();

create trigger board_arrows_touch_piece
  after insert or delete on public.board_arrows
  for each row
  when (pg_trigger_depth() = 0)
  execute function private.touch_piece();
