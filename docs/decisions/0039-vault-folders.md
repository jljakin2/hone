# 0039: The import reads the vault's folders

Date: 2026-12-23.

- **The folder says what a file is.** Numbers and emoji in a folder's name are ignored; a `kind:` in the frontmatter wins. Sources and atomic essays are notes with their own kind; a source also has a type. Inbox files are captures, grouped by working folder.
- **Tag files and templates are not notes.** They sit in `vault_texts`, only so an export gives them back byte for byte. A link to a tag file, or `[[x|#x]]` with no file, tags the note.
- **A `Source:` line above the first heading sets the source**, and ties the note to that source's page, which is `/notes/[id]`.
- **The re-sort is a button on the Import page**, one database call, all or nothing, safe to run twice. It changes no title or body. A kind, tag or source set by hand stays, and a tag file or template the writer gathered or changed stays a note, listed by name.
- **A note page sends its kind and source only when they were set there**, so a page left open cannot undo the re-sort or lose its words.
- **References (Mobbin).** Sources: [Bonsai's templates](https://mobbin.com/screens/0d34e829-db2b-4b7c-bb9d-5402a71092d5), types with counts beside plain rows. Tag page: [Voicenotes](https://mobbin.com/screens/10b818c8-3dc8-43ff-ba24-dd1edcc22ac8), filter chips over a list. Tags: [Mailchimp](https://mobbin.com/screens/f9d35128-d256-4f7c-853c-2e428ef95947), the plain rows, not the bulk actions. Inbox: Linear's grouped headings with counts, as in 0019.

**Rejected.** Cover cards as in [YouTube Podcasts](https://mobbin.com/screens/233d3b93-347f-49b0-9a03-89a266348b52): the vault has no covers. A separate table for sources: they are written in and linked like notes. Asking for a second import: it would add nothing to notes already here.
