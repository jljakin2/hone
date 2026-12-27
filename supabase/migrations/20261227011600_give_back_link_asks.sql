-- An ask refused before any model ran does not count against the day's 100
-- (decision 0056). Taking an ask now gives a ticket, and only its ticket gives
-- it back, once. The server keeps the tickets of the asks it pays for, so a
-- writer calling these functions can undo only an ask they counted themselves.

create table link_suggestions.asks_taken (
  ticket uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  day date not null
);

create index asks_taken_workspace_id_day_idx on link_suggestions.asks_taken (workspace_id, day);

-- No policy and no grant: only the two functions below reach it.
alter table link_suggestions.asks_taken enable row level security;
revoke all on link_suggestions.asks_taken from public, anon, authenticated;

-- Both now answer with a ticket, or null for no, in place of true or false.
drop function public.take_link_ask(uuid);
drop function link_suggestions.take_ask(uuid);

-- Runs as its owner because no one may write the count themselves. It checks
-- the caller belongs to the workspace.
create function link_suggestions.take_ask(workspace uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  most constant integer := 100;
  today constant date := (now() at time zone 'utc')::date;
  given uuid;
begin
  if not exists (
    select 1 from public.workspace_members m where m.workspace_id = workspace and m.user_id = (select auth.uid())
  ) then
    return null;
  end if;

  insert into public.link_ask_days as d (workspace_id, day, asks)
  values (workspace, today, 1)
  on conflict (workspace_id) do update
    set asks = case when d.day = excluded.day then d.asks + 1 else 1 end, day = excluded.day
    where d.day <> excluded.day or d.asks < most;
  if not found then
    return null;
  end if;

  delete from link_suggestions.asks_taken t where t.workspace_id = workspace and t.day <> today;
  insert into link_suggestions.asks_taken (workspace_id, day) values (workspace, today) returning ticket into given;
  return given;
end;
$$;

revoke execute on function link_suggestions.take_ask(uuid) from public, anon;
grant execute on function link_suggestions.take_ask(uuid) to authenticated;

-- Counts one paid ask about a note and gives its ticket, or null: a workspace has 100 a day.
create function public.take_link_ask(p_note uuid)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select link_suggestions.take_ask(n.workspace_id) from public.notes n where n.id = p_note;
$$;

revoke execute on function public.take_link_ask(uuid) from public, anon;
grant execute on function public.take_link_ask(uuid) to authenticated;

-- Runs as its owner, as take_ask does, and checks the same.
create function link_suggestions.give_back_ask(given uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  taken record;
begin
  -- The count is locked before the ticket, as in take_ask, so the two cannot deadlock.
  select d.workspace_id, d.day into taken
  from link_suggestions.asks_taken t
  join public.link_ask_days d on d.workspace_id = t.workspace_id
  join public.workspace_members m on m.workspace_id = t.workspace_id and m.user_id = (select auth.uid())
  where t.ticket = given
  for update of d;
  if not found then
    return;
  end if;

  -- Gone if it was given back meanwhile. One from an earlier day has nothing left to give back.
  delete from link_suggestions.asks_taken t where t.ticket = given and t.day = taken.day;
  if found then
    update public.link_ask_days d set asks = d.asks - 1 where d.workspace_id = taken.workspace_id;
  end if;
end;
$$;

revoke execute on function link_suggestions.give_back_ask(uuid) from public, anon;
grant execute on function link_suggestions.give_back_ask(uuid) to authenticated;

-- Uncounts the ask a ticket was given for, when it was refused before any model ran.
create function public.give_back_link_ask(p_ticket uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select link_suggestions.give_back_ask(p_ticket);
$$;

revoke execute on function public.give_back_link_ask(uuid) from public, anon;
grant execute on function public.give_back_link_ask(uuid) to authenticated;
