-- Every note and piece will belong to a workspace. A new account gets one,
-- with its owner as the only member. Others join in a later card.

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index workspaces_created_by_idx on public.workspaces (created_by);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index workspace_members_user_id_idx on public.workspace_members (user_id);

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

-- Signed-in people can read; nobody writes through the API yet.
-- Rows are made by the trigger below.
revoke all on public.workspaces, public.workspace_members from anon, authenticated;
grant select on public.workspaces, public.workspace_members to authenticated;

create policy "members read their own memberships"
  on public.workspace_members for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "members read their workspaces"
  on public.workspaces for select
  to authenticated
  using (
    exists (
      select 1
      from public.workspace_members m
      where m.workspace_id = workspaces.id
        and m.user_id = (select auth.uid())
    )
  );

-- Not exposed through the API.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Runs as its owner because it fires inside Supabase Auth, before the new
-- account has a session. It only ever writes rows for the user being created.
create function private.create_workspace_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace_id uuid;
begin
  insert into public.workspaces (name, created_by)
  values ('My workspace', new.id)
  returning id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, new.id, 'owner');

  return new;
end;
$$;

revoke execute on function private.create_workspace_for_new_user() from public, anon, authenticated;

create trigger on_auth_user_created_create_workspace
  after insert on auth.users
  for each row execute function private.create_workspace_for_new_user();
