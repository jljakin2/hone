-- A piece the writer has marked done, and when. Empty while it is in progress.
-- The update policy on pieces already limits a change to members of its
-- workspace; this only lets them change the new column too.

alter table public.pieces add column done_at timestamptz;

grant update (done_at) on public.pieces to authenticated;
