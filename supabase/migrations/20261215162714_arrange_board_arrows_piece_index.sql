-- Covers the arrows' foreign key to their piece, read when a piece is deleted.
create index board_arrows_piece_id_workspace_id_idx on public.board_arrows (piece_id, workspace_id);
