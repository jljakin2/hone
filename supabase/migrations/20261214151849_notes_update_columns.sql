-- A member edits a note's words, kind and place, never who made it or where it lives.
revoke update on public.notes from authenticated;
grant update (title, body, source, kind, in_inbox, updated_at) on public.notes to authenticated;
