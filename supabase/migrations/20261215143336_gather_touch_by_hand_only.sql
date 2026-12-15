-- Deleting a note takes it out of every piece by cascade. That is not the
-- writer working on those pieces, so it does not move them up the list.
drop trigger piece_notes_touch_piece on public.piece_notes;

create trigger piece_notes_touch_piece
  after insert or delete on public.piece_notes
  for each row
  when (pg_trigger_depth() = 0)
  execute function private.touch_piece();
