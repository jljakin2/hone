-- Notes and tags. Every row belongs to a workspace, and a person reaches a
-- row only through their membership of that workspace.

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  -- Plain Markdown, exactly as typed.
  body text not null default '' check (char_length(body) <= 100000),
  source text check (char_length(source) <= 2000),
  kind text check (kind in ('idea', 'question', 'quote', 'story', 'experiment')),
  -- A note made in a hurry waits in the inbox. It may have no kind until it is filed.
  in_inbox boolean not null default true,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('english'::regconfig, title || ' ' || body || ' ' || coalesce(source, ''))
  ) stored,
  constraint notes_filed_have_a_kind check (in_inbox or kind is not null),
  -- Lets note_tags check that a note and its tag share a workspace.
  unique (id, workspace_id)
);

create index notes_workspace_id_created_at_idx on public.notes (workspace_id, created_at desc);
create index notes_created_by_idx on public.notes (created_by);
create index notes_search_idx on public.notes using gin (search);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create unique index tags_workspace_id_name_idx on public.tags (workspace_id, lower(name));

create table public.note_tags (
  note_id uuid not null,
  tag_id uuid not null,
  workspace_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (note_id, tag_id),
  foreign key (note_id, workspace_id) references public.notes (id, workspace_id) on delete cascade,
  foreign key (tag_id, workspace_id) references public.tags (id, workspace_id) on delete cascade
);

create index note_tags_workspace_id_idx on public.note_tags (workspace_id);
create index note_tags_note_id_workspace_id_idx on public.note_tags (note_id, workspace_id);
create index note_tags_tag_id_workspace_id_idx on public.note_tags (tag_id, workspace_id);

alter table public.notes enable row level security;
alter table public.tags enable row level security;
alter table public.note_tags enable row level security;

revoke all on public.notes, public.tags, public.note_tags from anon, authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant select, insert on public.tags to authenticated;
grant select, insert, delete on public.note_tags to authenticated;

-- Membership is read through workspace_members, whose own policy shows a
-- person only their own memberships.

create policy "members read their workspace's notes"
  on public.notes for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add notes to their workspace"
  on public.notes for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's notes"
  on public.notes for update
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

create policy "members delete their workspace's notes"
  on public.notes for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's tags"
  on public.tags for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members add tags to their workspace"
  on public.tags for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's note tags"
  on public.note_tags for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members tag notes in their workspace"
  on public.note_tags for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members untag notes in their workspace"
  on public.note_tags for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );
