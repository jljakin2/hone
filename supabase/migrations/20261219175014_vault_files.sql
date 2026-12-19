-- Images from a vault (decision 0025). Each file is kept as its original bytes
-- in the vault-files bucket at {workspace_id}/{sha-256 of its lower-case vault
-- path}.{ext}, a fixed path, so an import that is tried again finds a file it
-- already sent. The row says where it was in the vault, so an export can write
-- it back there. A file is never changed once in: no update.
create table public.vault_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_path text not null check (char_length(source_path) between 1 and 1000),
  -- The file's name in lower case: what an embed such as ![[diagram.png]] finds it by.
  name_key text generated always as (lower(regexp_replace(source_path, '^.*/', ''))) stored,
  storage_path text not null unique check (char_length(storage_path) <= 300),
  content_type text not null check (
    content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif')
  ),
  byte_size integer not null check (byte_size between 1 and 20971520),
  -- Null where the browser that sent it could not read its size.
  width integer check (width between 1 and 100000),
  height integer check (height between 1 and 100000),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint vault_files_path_in_workspace check (starts_with(storage_path, workspace_id::text || '/'))
);

-- Paths that differ only in case are one file on most computers, and one storage path here.
create unique index vault_files_workspace_id_source_path_key on public.vault_files (workspace_id, lower(source_path));
create index vault_files_workspace_id_name_key_idx on public.vault_files (workspace_id, name_key);
create index vault_files_created_by_idx on public.vault_files (created_by);

alter table public.vault_files enable row level security;

revoke all on public.vault_files from anon, authenticated;
grant select, insert, delete on public.vault_files to authenticated;

create policy "members read their workspace's vault files"
  on public.vault_files for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add vault files to their workspace"
  on public.vault_files for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members delete their workspace's vault files"
  on public.vault_files for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Records one batch of files already sent. A path already here, in any case,
-- is left as it is. Runs as the caller, so row-level security decides.
-- Returns how many were added.
create function public.import_vault_files(p_workspace_id uuid, p_files jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  added integer;
begin
  insert into public.vault_files (workspace_id, source_path, storage_path, content_type, byte_size, width, height)
  select
    p_workspace_id,
    file ->> 'path',
    file ->> 'storagePath',
    file ->> 'type',
    (file ->> 'bytes')::integer,
    (file ->> 'width')::integer,
    (file ->> 'height')::integer
  from jsonb_array_elements(p_files) file
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

revoke execute on function public.import_vault_files(uuid, jsonb) from public, anon;
grant execute on function public.import_vault_files(uuid, jsonb) to authenticated;

-- The files. Private: the app reads them through short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vault-files',
  'vault-files',
  false,
  20971520,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
);

-- The first folder is the workspace; a member reaches only their own.
create policy "members read their workspace's vault file objects"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'vault-files'
    and (storage.foldername(name))[1] in (
      select m.workspace_id::text from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add vault file objects to their workspace"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'vault-files'
    and (storage.foldername(name))[1] in (
      select m.workspace_id::text from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members delete their workspace's vault file objects"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'vault-files'
    and (storage.foldername(name))[1] in (
      select m.workspace_id::text from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );
