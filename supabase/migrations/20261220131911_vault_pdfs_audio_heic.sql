-- PDFs, audio and HEIC photos from a vault (decision 0029), kept as their
-- original bytes beside the images and videos. PDFs and audio up to 50 MB,
-- like videos; HEIC and HEIF are images, up to 20 MB. Browsers other than
-- Safari cannot draw HEIC, so the import also keeps a JPEG copy made in the
-- browser, at the original's storage path plus ".jpg", only for showing. The
-- export writes the original alone.
alter table public.vault_files drop constraint vault_files_content_type_check;
alter table public.vault_files add constraint vault_files_content_type_check check (
  content_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif',
    'video/mp4', 'video/webm', 'video/quicktime',
    'application/pdf',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/aac'
  )
);

alter table public.vault_files drop constraint vault_files_byte_size_check;
alter table public.vault_files add constraint vault_files_byte_size_check check (
  byte_size between 1 and case when content_type like 'image/%' then 20971520 else 52428800 end
);

-- Null where the photo could not be drawn: the note then says it can't be shown.
-- Fixed by the original's path, so it is always in the same workspace's folder.
alter table public.vault_files add column preview_path text;
alter table public.vault_files add constraint vault_files_preview_path_check check (
  preview_path is null
  or (content_type in ('image/heic', 'image/heif') and preview_path = storage_path || '.jpg')
);

-- As before, with the copy's path.
create or replace function public.import_vault_files(p_workspace_id uuid, p_files jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  added integer;
begin
  insert into public.vault_files (workspace_id, source_path, storage_path, content_type, byte_size, width, height, preview_path)
  select
    p_workspace_id,
    file ->> 'path',
    file ->> 'storagePath',
    file ->> 'type',
    (file ->> 'bytes')::integer,
    (file ->> 'width')::integer,
    (file ->> 'height')::integer,
    file ->> 'previewPath'
  from jsonb_array_elements(p_files) file
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

revoke execute on function public.import_vault_files(uuid, jsonb) from public, anon;
grant execute on function public.import_vault_files(uuid, jsonb) to authenticated;

update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif',
    'video/mp4', 'video/webm', 'video/quicktime',
    'application/pdf',
    'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/aac'
  ]
where id = 'vault-files';
