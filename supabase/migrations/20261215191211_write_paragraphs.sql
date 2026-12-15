-- Write: the writer's paragraph under each point of a piece, kept as
-- sentences. Each sentence keeps every try the writer wrote at it and the one
-- chosen for the piece. A paragraph belongs to an idea or a gathered note, never
-- to a spot on the board, so changing the arrows only moves where it shows.

create table public.piece_paragraphs (
  -- Made by the app, so saving a new paragraph twice makes it once.
  id uuid primary key,
  piece_id uuid not null,
  workspace_id uuid not null,
  idea_id uuid,
  note_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Under one idea or one note. Neither once that card has left the piece: the words stay.
  check (num_nonnulls(idea_id, note_id) <= 1),
  unique (piece_id, idea_id),
  unique (piece_id, note_id),
  -- Lets sentences check that they share the paragraph's workspace.
  unique (id, workspace_id),
  foreign key (piece_id, workspace_id) references public.pieces (id, workspace_id) on delete cascade,
  foreign key (idea_id, piece_id, workspace_id) references public.piece_ideas (id, piece_id, workspace_id)
    on delete set null (idea_id),
  foreign key (piece_id, note_id) references public.piece_notes (piece_id, note_id) on delete set null (note_id)
);

create index piece_paragraphs_piece_id_workspace_id_idx on public.piece_paragraphs (piece_id, workspace_id);
create index piece_paragraphs_workspace_id_idx on public.piece_paragraphs (workspace_id);
create index piece_paragraphs_idea_id_idx on public.piece_paragraphs (idea_id, piece_id, workspace_id);

create table public.paragraph_sentences (
  id uuid primary key,
  paragraph_id uuid not null,
  workspace_id uuid not null,
  -- Its place in the paragraph. Null once the writer took it out of the text;
  -- it stays, with its tries, until they put it back.
  position integer check (position >= 0),
  -- The spaces and line breaks the writer typed after it.
  gap text not null default '' check (char_length(gap) <= 200 and btrim(gap, E' \t\r\n') = ''),
  chosen_try uuid not null,
  unique (id, workspace_id),
  foreign key (paragraph_id, workspace_id) references public.piece_paragraphs (id, workspace_id) on delete cascade
);

create index paragraph_sentences_paragraph_id_workspace_id_idx on public.paragraph_sentences (paragraph_id, workspace_id);
create index paragraph_sentences_workspace_id_idx on public.paragraph_sentences (workspace_id);

create table public.sentence_tries (
  id uuid primary key,
  sentence_id uuid not null,
  workspace_id uuid not null,
  -- In the order written; the first is what the writer typed.
  position integer not null check (position >= 0),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  unique (sentence_id, position),
  -- Lets a sentence check that the try it chose is its own.
  unique (id, sentence_id),
  foreign key (sentence_id, workspace_id) references public.paragraph_sentences (id, workspace_id) on delete cascade
);

create index sentence_tries_workspace_id_idx on public.sentence_tries (workspace_id);

-- The chosen try is one of the sentence's own. Checked when the transaction
-- ends, since a new sentence and its first try are saved together.
alter table public.paragraph_sentences
  add foreign key (chosen_try, id) references public.sentence_tries (id, sentence_id) deferrable initially deferred;
create index paragraph_sentences_chosen_try_idx on public.paragraph_sentences (chosen_try, id);

alter table public.piece_paragraphs enable row level security;
alter table public.paragraph_sentences enable row level security;
alter table public.sentence_tries enable row level security;

revoke all on public.piece_paragraphs, public.paragraph_sentences, public.sentence_tries from anon, authenticated;
grant select, insert on public.piece_paragraphs to authenticated;
grant update (updated_at) on public.piece_paragraphs to authenticated;
grant select, insert, delete on public.paragraph_sentences to authenticated;
grant update (position, gap, chosen_try) on public.paragraph_sentences to authenticated;
-- A try is never deleted on its own: it goes only with its sentence.
grant select, insert on public.sentence_tries to authenticated;
grant update (body) on public.sentence_tries to authenticated;

create policy "members read their workspace's paragraphs"
  on public.piece_paragraphs for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members write paragraphs in their workspace"
  on public.piece_paragraphs for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's paragraphs"
  on public.piece_paragraphs for update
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

create policy "members read their workspace's sentences"
  on public.paragraph_sentences for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members write sentences in their workspace"
  on public.paragraph_sentences for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members change their workspace's sentences"
  on public.paragraph_sentences for update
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

create policy "members remove their workspace's sentences"
  on public.paragraph_sentences for delete
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members read their workspace's tries"
  on public.sentence_tries for select
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

create policy "members write tries in their workspace"
  on public.sentence_tries for insert
  to authenticated
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Typing in the page changes the try in the piece. The other tries stay as written.
create policy "members change the chosen try in their workspace"
  on public.sentence_tries for update
  to authenticated
  using (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
    and id in (select s.chosen_try from public.paragraph_sentences s where s.id = sentence_id)
  )
  with check (
    workspace_id in (
      select m.workspace_id from public.workspace_members m where m.user_id = (select auth.uid())
    )
  );

-- Saves a paragraph's whole state in one transaction: its sentences in
-- order, the ones taken out of the text, every try and the one chosen. Runs
-- as the caller, so row-level security still decides what it can reach.
-- sentences: [{ "id", "placed", "gap", "chosen", "tries": [{ "id", "body" }] }]
create function public.save_paragraph(paragraph uuid, piece uuid, idea uuid, note uuid, sentences jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  sentence jsonb;
  attempt jsonb;
  this_sentence uuid;
  try_id uuid;
  place integer := 0;
  try_place integer;
  kept uuid[] := '{}';
  stored_paragraph uuid;
  stored_sentence uuid;
  stored_body text;
begin
  if jsonb_typeof(sentences) is distinct from 'array' or jsonb_array_length(sentences) > 1000 then
    raise exception 'A paragraph is a list of at most 1000 sentences.' using errcode = '22023';
  end if;

  select p.workspace_id into workspace from public.piece_paragraphs p where p.id = paragraph;
  if workspace is null then
    select pc.workspace_id into workspace from public.pieces pc where pc.id = piece;
    if workspace is null then
      raise exception 'No such piece.' using errcode = 'P0002';
    end if;
    insert into public.piece_paragraphs (id, piece_id, workspace_id, idea_id, note_id)
    values (paragraph, piece, workspace, idea, note);
  else
    update public.piece_paragraphs p set updated_at = now() where p.id = paragraph;
  end if;

  for sentence in select value from jsonb_array_elements(sentences) loop
    this_sentence := (sentence ->> 'id')::uuid;
    if jsonb_typeof(sentence -> 'tries') is distinct from 'array'
      or jsonb_array_length(sentence -> 'tries') not between 1 and 200 then
      raise exception 'A sentence has between 1 and 200 tries.' using errcode = '22023';
    end if;

    select s.paragraph_id into stored_paragraph from public.paragraph_sentences s where s.id = this_sentence;
    if not found then
      insert into public.paragraph_sentences (id, paragraph_id, workspace_id, position, gap, chosen_try)
      values (
        this_sentence, paragraph, workspace,
        case when (sentence ->> 'placed')::boolean then place end,
        sentence ->> 'gap', (sentence ->> 'chosen')::uuid
      );
    elsif stored_paragraph = paragraph then
      update public.paragraph_sentences s
      set position = case when (sentence ->> 'placed')::boolean then place end,
          gap = sentence ->> 'gap',
          chosen_try = (sentence ->> 'chosen')::uuid
      where s.id = this_sentence;
    else
      raise exception 'That sentence is in another paragraph.' using errcode = '22023';
    end if;
    if (sentence ->> 'placed')::boolean then
      place := place + 1;
    end if;
    kept := kept || this_sentence;

    try_place := 0;
    for attempt in select value from jsonb_array_elements(sentence -> 'tries') loop
      try_id := (attempt ->> 'id')::uuid;
      select t.sentence_id, t.body into stored_sentence, stored_body from public.sentence_tries t where t.id = try_id;
      if not found then
        insert into public.sentence_tries (id, sentence_id, workspace_id, position, body)
        values (try_id, this_sentence, workspace, try_place, attempt ->> 'body');
      elsif stored_sentence is distinct from this_sentence then
        raise exception 'That try belongs to another sentence.' using errcode = '22023';
      elsif stored_body is distinct from attempt ->> 'body' then
        update public.sentence_tries t set body = attempt ->> 'body' where t.id = try_id;
        if not found then
          raise exception 'Only the try in the piece changes.' using errcode = '22023';
        end if;
      end if;
      try_place := try_place + 1;
    end loop;
  end loop;

  -- A sentence no longer listed was deleted from the text with only the one try.
  delete from public.paragraph_sentences s where s.paragraph_id = paragraph and s.id <> all (kept);
end;
$$;

revoke execute on function public.save_paragraph(uuid, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_paragraph(uuid, uuid, uuid, uuid, jsonb) to authenticated;

-- Writing is work on the piece, so saving moves it up the list. A paragraph
-- losing its card by cascade is not.
create trigger piece_paragraphs_touch_piece
  after insert or update on public.piece_paragraphs
  for each row
  when (pg_trigger_depth() = 0)
  execute function private.touch_piece();
