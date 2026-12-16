-- The inbox as a pile (decision 0015). A capture needs no title until it is
-- filed, can hold images, and shows the links in its words as cards.

alter table public.notes drop constraint notes_title_check;
alter table public.notes
  add constraint notes_title_check check (
    char_length(btrim(title)) <= 300
    and (in_inbox or char_length(btrim(title)) >= 1)
  );
alter table public.notes alter column title set default '';

-- Images in a note. The file is in the note-images bucket at
-- {workspace_id}/{note_id}/{file}; the row says how big it is, so the pile
-- can leave room for it before it loads.
create table public.note_images (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  note_id uuid not null,
  storage_path text not null unique check (char_length(storage_path) <= 300),
  content_type text not null check (
    content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif')
  ),
  byte_size integer not null check (byte_size between 1 and 10485760),
  width integer not null check (width between 1 and 20000),
  height integer not null check (height between 1 and 20000),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade,
  -- A row can only point at a file in its own note's folder.
  constraint note_images_path_in_note check (
    starts_with(storage_path, workspace_id::text || '/' || note_id::text || '/')
  )
);

create index note_images_note_id_workspace_id_idx on public.note_images (note_id, workspace_id);
create index note_images_workspace_id_idx on public.note_images (workspace_id);
create index note_images_created_by_idx on public.note_images (created_by);

-- What a link in a note points at: the page's own title and site name, read
-- once. Kept per workspace, so no one learns which pages another saved.
-- Neither set means the page could not be read.
create table public.link_previews (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  url text not null check (char_length(url) between 1 and 2000),
  title text check (char_length(title) <= 300),
  site_name text check (char_length(site_name) <= 100),
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, url)
);

alter table public.note_images enable row level security;
alter table public.link_previews enable row level security;

revoke all on public.note_images, public.link_previews from anon, authenticated;
grant select, insert, delete on public.note_images to authenticated;
grant select, insert on public.link_previews to authenticated;
grant update (title, site_name, fetched_at) on public.link_previews to authenticated;

create policy "members read their workspace's note images"
  on public.note_images for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add images to their workspace's notes"
  on public.note_images for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members delete their workspace's note images"
  on public.note_images for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's link previews"
  on public.link_previews for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add link previews to their workspace"
  on public.link_previews for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members refresh their workspace's link previews"
  on public.link_previews for update
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  )
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- The files. Private: the app shows them through short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'note-images',
  'note-images',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
);

-- The first folder is the workspace; a member reaches only their own.
create policy "members read their workspace's image files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'note-images'
    and (storage.foldername(name))[1] in (
      select m.workspace_id::text from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- The second folder must be a note in that workspace that the member can read.
create policy "members add image files to their workspace's notes"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'note-images'
    and (storage.foldername(name))[1] in (
      select m.workspace_id::text from public.workspace_members m where m.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.notes n
      where n.id::text = (storage.foldername(name))[2]
        and n.workspace_id::text = (storage.foldername(name))[1]
    )
  );

create policy "members delete their workspace's image files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'note-images'
    and (storage.foldername(name))[1] in (
      select m.workspace_id::text from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );
