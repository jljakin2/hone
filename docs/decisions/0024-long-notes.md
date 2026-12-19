# 0024: A note holds 500,000 characters

Date: 2026-12-19. The owner's request: "I need to resolve the issue first where my vault gets in ... We need to handle the character problem." Notes over 100,000 characters were left out of the vault import.

## Chosen

- **One limit, 500,000 characters, for every note.** `bodyMax`, and a new migration for the `notes.body` and `notes.frontmatter` checks, counted in characters as Postgres counts them. Captures now count the same way rather than in UTF-16 units. A longer note is still listed under "Not brought in" with "Longer than 500,000 characters." Supersedes the 100,000 in decisions 0006 and 0015.
- **Server actions take 4MB** (`experimental.serverActions.bodySizeLimit` in `next.config.ts`), under the 4.5MB a Vercel function request may carry. 500,000 characters is up to 2MB of JSON at four bytes each; the import and the inbox send a note through a server action. A vault note over 3.5MB of JSON, which needs a long frontmatter as well, is listed as "Too large to bring in." A filed note saves through `/note-save`, a route, which the setting does not cover.
- **The live preview draws only the lines on screen**, a view plugin over `view.viewport` in place of a state field over the whole note; a hidden range is cut at line breaks, which a plugin may not hide. Measured: a key in a 500,000-character note redrew in 18 ms median, 47 ms worst; now under 1 ms. In Chrome against the production build, 33 keys at the end of a 499,000-character note of paragraphs made no task over 50 ms. A note that is one 500,000-character paragraph still takes about 65 ms a key, in the Markdown parse.
- **Search reads the first 200,000 characters of a note's text.** Search holds at most 1MB of words; 500,000 characters of distinct words passed that and the note could not be saved.

## Rejected

- **Splitting long notes.** The card says not to.
- **A smaller limit for multi-byte text.** It would list a note as too long that the database keeps.
