-- Changes to a piece that take more than one row happen in one transaction.
-- Both functions run as the caller, so row-level security still decides
-- which notes, pieces and ideas they can reach.

-- Starts a piece with no claim and two of the writer's notes gathered for it.
create function public.start_piece_from_notes(note_ids uuid[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  new_piece uuid;
begin
  if cardinality(note_ids) is distinct from 2 or note_ids[1] = note_ids[2] then
    raise exception 'Pick two different notes.' using errcode = '22023';
  end if;

  select n.workspace_id into workspace
  from public.notes n
  where n.id = any (note_ids)
  group by n.workspace_id
  having count(*) = 2;
  if workspace is null then
    raise exception 'Both notes must be the writer''s, in one workspace.' using errcode = 'P0002';
  end if;

  insert into public.pieces (workspace_id) values (workspace) returning id into new_piece;
  insert into public.piece_notes (piece_id, note_id, workspace_id)
  select new_piece, note_id, workspace from unnest(note_ids) as note_id;
  return new_piece;
end;
$$;

-- Numbers a piece's ideas in the order given. The ids must be every idea of
-- the piece, each once, so a stale list cannot leave two ideas in one place.
create function public.reorder_piece_ideas(piece uuid, idea_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select count(*) from public.piece_ideas i where i.piece_id = piece) <> coalesce(cardinality(idea_ids), 0)
    or (select count(distinct given) from unnest(idea_ids) as given) <> coalesce(cardinality(idea_ids), 0)
    or exists (
      select 1 from unnest(idea_ids) as given (id)
      where not exists (select 1 from public.piece_ideas i where i.id = given.id and i.piece_id = piece)
    )
  then
    raise exception 'The ideas given are not the piece''s ideas.' using errcode = '22023';
  end if;

  update public.piece_ideas i
  set position = given.ord - 1
  from unnest(idea_ids) with ordinality as given (id, ord)
  where i.id = given.id and i.piece_id = piece;
end;
$$;

revoke execute on function public.start_piece_from_notes(uuid[]) from public, anon;
revoke execute on function public.reorder_piece_ideas(uuid, uuid[]) from public, anon;
grant execute on function public.start_piece_from_notes(uuid[]) to authenticated;
grant execute on function public.reorder_piece_ideas(uuid, uuid[]) to authenticated;

-- Changing an idea changes the piece, so the piece moves up the list.
create function private.touch_piece()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.pieces set updated_at = now() where id = coalesce(new.piece_id, old.piece_id);
  return null;
end;
$$;

revoke execute on function private.touch_piece() from public, anon, authenticated;

create trigger piece_ideas_touch_piece
  after insert or update or delete on public.piece_ideas
  for each row execute function private.touch_piece();
