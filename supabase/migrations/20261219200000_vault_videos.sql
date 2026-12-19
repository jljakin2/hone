-- Videos from a vault (decision 0027): MP4, WebM and MOV, kept as their
-- original bytes beside the images, up to 50 MB each, the most Supabase's
-- Free plan takes in one file. Images stay at 20 MB, which the app checks.
alter table public.vault_files drop constraint vault_files_content_type_check;
alter table public.vault_files add constraint vault_files_content_type_check check (
  content_type in (
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
    'video/mp4', 'video/webm', 'video/quicktime'
  )
);

alter table public.vault_files drop constraint vault_files_byte_size_check;
alter table public.vault_files add constraint vault_files_byte_size_check check (
  byte_size between 1 and case when content_type like 'video/%' then 52428800 else 20971520 end
);

update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
    'video/mp4', 'video/webm', 'video/quicktime'
  ]
where id = 'vault-files';
