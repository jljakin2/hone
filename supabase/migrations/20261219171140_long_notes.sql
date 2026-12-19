-- A note may hold up to 500,000 characters, in its text and in the
-- frontmatter it came in with from a vault. Each check is replaced in one
-- statement, so there is no moment without one.

alter table public.notes
  drop constraint if exists notes_body_check,
  add constraint notes_body_check check (char_length(body) <= 500000);

alter table public.notes
  drop constraint if exists notes_frontmatter_check,
  add constraint notes_frontmatter_check check (char_length(frontmatter) <= 500000);

-- Search holds at most 1MB of words, which 500,000 characters of distinct
-- words can pass, and then the note could not be saved at all. Search reads
-- the first 200,000 characters of the text: at most 800KB with the title and
-- the source, and twice what a note could hold before.
drop index public.notes_search_idx;

alter table public.notes drop column search;

alter table public.notes
  add column search tsvector generated always as (
    to_tsvector('english'::regconfig, title || ' ' || left(body, 200000) || ' ' || coalesce(source, ''))
  ) stored;

create index notes_search_idx on public.notes using gin (search);
