-- Gather: a member takes a note back out of their piece. The note itself stays.
grant delete on public.piece_notes to authenticated;

create policy "members take notes out of their workspace's pieces"
  on public.piece_notes for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Gathering or removing a note changes the piece, so it moves up the list.
create trigger piece_notes_touch_piece
  after insert or delete on public.piece_notes
  for each row execute function private.touch_piece();
