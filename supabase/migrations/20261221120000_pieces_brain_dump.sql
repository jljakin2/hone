-- A piece's brain dump: the writer's own long, messy words, kept as typed.
-- The update policy on pieces already limits a change to members of its
-- workspace; this only lets them change the new column too.

alter table public.pieces
  add column brain_dump text not null default '' check (char_length(brain_dump) <= 100000);

grant update (brain_dump) on public.pieces to authenticated;
