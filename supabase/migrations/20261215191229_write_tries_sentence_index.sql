-- Covers the tries' foreign key to their sentence, read when a sentence is deleted.
create index sentence_tries_sentence_id_workspace_id_idx on public.sentence_tries (sentence_id, workspace_id);
