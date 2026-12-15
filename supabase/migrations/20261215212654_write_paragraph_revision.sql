-- A save names the revision of the paragraph it was made from. A page showing
-- an older state, in another tab or brought back by the browser's Back button,
-- is refused instead of overwriting newer words. A try the writer edits and then
-- swaps out before the save goes through is saved too.

alter table public.piece_paragraphs add column revision integer not null default 0;
grant update (revision) on public.piece_paragraphs to authenticated;

drop function public.save_paragraph(uuid, uuid, uuid, uuid, jsonb);

-- Saves a paragraph's whole state in one transaction: its sentences in
-- order, the ones taken out of the text, every try and the one chosen. Runs
-- as the caller, so row-level security still decides what it can reach.
-- seen: the revision the page last had; 0 for a paragraph not saved yet.
-- sentences: [{ "id", "placed", "gap", "chosen", "tries": [{ "id", "body" }] }]
-- Returns the paragraph's new revision. Raises 40001 when the page is out of date.
create function public.save_paragraph(paragraph uuid, piece uuid, idea uuid, note uuid, seen integer, sentences jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  workspace uuid;
  stored_revision integer;
  sentence jsonb;
  attempt jsonb;
  this_sentence uuid;
  try_id uuid;
  place integer := 0;
  try_place integer;
  kept uuid[] := '{}';
  later jsonb;
  stored_paragraph uuid;
  stored_sentence uuid;
  stored_body text;
begin
  if jsonb_typeof(sentences) is distinct from 'array' or jsonb_array_length(sentences) > 1000 then
    raise exception 'A paragraph is a list of at most 1000 sentences.' using errcode = '22023';
  end if;

  select p.workspace_id, p.revision into workspace, stored_revision
  from public.piece_paragraphs p where p.id = paragraph for update;
  if workspace is null then
    if seen <> 0 then
      raise exception 'The paragraph changed somewhere else.' using errcode = '40001';
    end if;
    select pc.workspace_id into workspace from public.pieces pc where pc.id = piece;
    if workspace is null then
      raise exception 'No such piece.' using errcode = 'P0002';
    end if;
    begin
      insert into public.piece_paragraphs (id, piece_id, workspace_id, idea_id, note_id, revision)
      values (paragraph, piece, workspace, idea, note, 1);
    exception when unique_violation then
      -- Another page saved the first words under this point.
      raise exception 'The paragraph changed somewhere else.' using errcode = '40001';
    end;
    stored_revision := 0;
  elsif stored_revision <> seen then
    raise exception 'The paragraph changed somewhere else.' using errcode = '40001';
  else
    update public.piece_paragraphs p set updated_at = now(), revision = stored_revision + 1 where p.id = paragraph;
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
      -- The choice changes after the tries, so the try that was in the piece can still take its last edit.
      update public.paragraph_sentences s
      set position = case when (sentence ->> 'placed')::boolean then place end,
          gap = sentence ->> 'gap'
      where s.id = this_sentence;
    else
      raise exception 'That sentence is in another paragraph.' using errcode = '22023';
    end if;
    if (sentence ->> 'placed')::boolean then
      place := place + 1;
    end if;
    kept := kept || this_sentence;

    later := '[]';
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
          -- Not the try in the piece yet: it may be the one being chosen now.
          later := later || attempt;
        end if;
      end if;
      try_place := try_place + 1;
    end loop;

    update public.paragraph_sentences s
    set chosen_try = (sentence ->> 'chosen')::uuid
    where s.id = this_sentence and s.chosen_try is distinct from (sentence ->> 'chosen')::uuid;

    for attempt in select value from jsonb_array_elements(later) loop
      update public.sentence_tries t set body = attempt ->> 'body' where t.id = (attempt ->> 'id')::uuid;
      if not found then
        raise exception 'Only the try in the piece changes.' using errcode = '22023';
      end if;
    end loop;
  end loop;

  -- A sentence no longer listed was deleted from the text with only the one try.
  delete from public.paragraph_sentences s where s.paragraph_id = paragraph and s.id <> all (kept);
  return stored_revision + 1;
end;
$$;

revoke execute on function public.save_paragraph(uuid, uuid, uuid, uuid, integer, jsonb) from public, anon;
grant execute on function public.save_paragraph(uuid, uuid, uuid, uuid, integer, jsonb) to authenticated;
