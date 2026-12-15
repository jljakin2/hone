# 0011: Take a vault back out

Date: 2026-12-15. Card 11.

## Chosen

- **One .zip, made in the browser.** A browser cannot write a folder on every system, so the export is `hone-notes.zip`; unzipped, it is the folder. The page reads the notes through two server actions, `exportNotes` (500 notes a page, each page following on from the last note's id) and `exportLinks`, so row-level security decides what is read. The files and the list of differences are worked out in the browser, and fflate zips them.
- **Paths.** An imported note goes back to its `source_path`. A note made in Hone goes to `<title>.md` at the top, oldest first. Characters a file name or a wikilink cannot hold (`/ \ : * ? " < > | [ ] # ^` and control characters) become `-`, leading dots go, and names stop at 200 characters. A name already taken, ignoring case, gets ` 2`, ` 3`. A stored path that would land outside the folder (`..`, a leading `/`), or that differs from another only in case, is named the same way.
- **Frontmatter.** An imported note's frontmatter goes back as it was stored. Only the `title`, `tags` and `kind` lines are rewritten, in place, and only when they no longer say what the note says; a missing one is added. Tags are compared ignoring case, as Obsidian does, so `Habits` and `habits` leave the line alone. Tags written as `#tags` in the text are not repeated in the frontmatter. A note made in Hone gets a frontmatter only when it needs one: a title that differs from its file name, tags, a kind other than idea. A tag is a block list item; spaces, commas and `#` become `-`. A note's source is written as `source:`.
- **Links.** Bodies are written as they are. A link in Hone that neither note's text makes, such as one made with Tie it back, goes in a `## Links` section at the end of the note whose path sorts first, as `[[Name]]`, `[[folder/Name]]` when two notes share a name, or a Markdown link when the path holds a character a wikilink cannot. Card 6's import reads each one back to the same pair, and a second export adds nothing.
- **Nothing differs silently, and the list cannot drift.** Before the download, the page runs card 6's own `readVault` and `planImport` over the files in memory, as if the folder were imported into an empty workspace, and compares what it would make with the workspace: each note's title, kind, text, tags (with their spelling) and links. Every difference it finds is listed on the note, with why, beside what the export itself did (made in Hone, saved under another file name, frontmatter added or updated, links added under `## Links`, an empty frontmatter so a leading `---` stays in the text, in the inbox, a source the import does not read back yet). Two lines cover the whole workspace: tags on no note, which a vault cannot hold and are not exported, and a tag whose spelling changes because the first note to write it spells it differently. A `#tag` the import leaves off makes no claim. Line endings are always LF and only notes go out; the page says both once.
- **The import names a tag by its first spelling.** Card 6's `import_vault_notes` kept any one spelling of a tag written two ways. Migration `20261215020004_vault_import_tag_spelling` makes it the first spelling met, in the order the notes are sent (by path), which is what the preview and this list predict.
- **A case clash keeps its links.** Two imported paths that differ only in case would be one file on most computers, so the later one is saved as ` 2`. Its Hone links no longer match the other notes' text, so they go under `## Links` as `[[case 2]]`, and a text link that now points at the other file is listed as a link the note gains.
- **The screen.** `/export`, from "Export notes" under "Import notes" in the sidebar footer. A page of its own, not a section of the import page, because the two flows share nothing but the summary rows.
- **The proof.** `e2e/export.spec.ts` imports `e2e/fixtures/vault`, exports it, and compares every Markdown file byte for byte; only the two files the import listed as not brought in are missing. A second test makes a note with an unsafe title and a tag with a space, spells a tag in capitals in another note's text, adds a tag on no note, links two notes through Tie it back, checks the listed differences, imports the export into the emptied workspace, and finds the same notes, tags and links, changed only as listed. Tested by hand at 3,000 notes of 5KB with 2,000 links: six pages, a 0.5MB zip, about six seconds.
- **YAML strings.** The frontmatter reader now reads double-quoted escapes and doubled single quotes, so a title with quotes in it comes back as written.

## References (Mobbin)

- Plane's workspace Exports page, a bordered card of rows and one Export button: https://mobbin.com/screens/9374340d-8182-4ae9-9677-8b9b24918dc3. Taken: a page of its own with one action. Not taken: format and project pickers, and a table of past exports; there is one format and nothing is kept on the server.
- Linear's settings pages, sections of label and value rows in a bordered card: https://mobbin.com/screens/fea37c46-ab06-4d46-86c7-333ffb0db455. Taken: the rows, the same ones the import page uses.
- Air's audit log export, one line saying what the file holds above an Export button: https://mobbin.com/screens/0c9f554a-1433-4f00-8546-bd6d067a0abe. Taken: one plain line about the file next to the button.
- Spellbook's Download menu, with file type options in a popover: https://mobbin.com/screens/bbdf9fdd-6270-4162-9899-c4234a62d662. Not taken: a menu for one choice.
- Notion's import settings: https://mobbin.com/screens/f6bf47e4-bdeb-49ea-b32a-8dd986b0a54a. Not taken: a settings modal; Hone has no settings area yet, and import already lives on a page.

## Rejected

- **Writing a folder with the File System Access API.** Chromium only.
- **Zipping on the server.** The whole workspace would sit in one response, and a route handler would need its own sign-in check.
- **A hand-written zip writer.** fflate is small, has no dependencies, compresses, and also reads zips in the tests.
- **Rewriting tags as `#tags` in the body, or rewriting links in the body.** The body is the writer's text.
- **Offset pages.** A note deleted during the read would shift the pages and drop another note.

## Not built

Exporting pieces and whiteboards. A live link to a folder. Reading `source:` back on import: it needs the import function to take a source, a new card.
