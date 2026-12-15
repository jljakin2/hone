# 0006: Bring in a vault

Date: 2026-12-15. Card 6.

## Chosen

- **The browser reads the folder; the server only saves.** The writer picks a folder (`<input webkitdirectory>`) or drops one on the page. Every file is read and parsed in the browser, and the preview is worked out there against the paths and tag names already in the workspace. Nothing is sent until the writer confirms.
- **Obsidian's rules, as the general manager set them.** Title: the frontmatter's `title`, else the file name without `.md`. Body: the Markdown after the frontmatter, `[[wikilinks]]` kept in the text, with line breaks saved as LF as card 4 does. Tags: frontmatter `tags` (a list or a comma or space string, `#` dropped) plus `#tags` in the text, outside code. Nested tags such as `area/money` stay whole. Tags match existing ones ignoring case. Kind: frontmatter `kind` if it is one of the five, else idea. Imported notes skip the inbox.
- **Links.** `[[Name]]`, `[[Name|alias]]`, `[[Name#heading]]`, `[[folder/Name]]`, embeds of notes, and Markdown links to `.md` files. A link is found beside the linking note first, then from the top of the vault, then by any path ending in it, shortest first, ignoring case. A link to the note itself is ignored. Links to images and other attachments are neither links nor missing.
- **The frontmatter is kept.** A nullable `frontmatter` column holds the YAML as written, without its `---` lines, so aliases, dates and any other key survive for export (card 11). `docs/product.md` says nothing may be lost. The app does not show it.
- **No duplicates, by path.** A nullable `source_path` column holds each imported note's path in the vault, unique per workspace. On a second import, a path already here is left exactly as it is: its title, body, tags and links are never touched. Only new notes, the tags they need, and links that touch a new note are added. A link between two notes already here is not put back, because the writer may have removed it. Members cannot change `source_path`.
- **Batches through two functions.** `import_vault_notes` adds up to 100 notes (about 512KB, under the 1MB a server action accepts) with their tags and note tags in one transaction. `import_vault_links` adds up to 2,000 links by path pair. Both run as the caller (`SECURITY INVOKER`), so row-level security decides, as for every other write. Signed-out visitors cannot run them. Every insert skips what is already there, so Try again carries on from the batch that failed and brings in nothing twice. A note too large for one request (over 800KB as JSON) is listed and left out.
- **Nothing is left out silently.** "Not brought in" lists images ("Images are not brought in yet"), other files, files over the size limits, hidden folders such as `.obsidian/` (one line each, with a file count), and tags over 60 characters. "Links to missing files" lists each "note → target" whose file was not in the folder, before and after the import. No placeholder notes are made.
- **The screen.** `/import`, reached from a quiet "Import notes" item at the foot of the sidebar, above Members. A dashed drop area with "Choose a folder". The preview and the result are the same five rows (Notes, Tags, Links, Links to missing files, Not brought in), label on the left and count on the right, then the two lists. The button says how many notes it will bring in. When nothing is new, there is no button, only "Everything in this folder is already here."

## References (Mobbin)

- Shopify's customer import summary, a bordered list of label and count rows, with "Duplicates skipped": https://mobbin.com/screens/8335ff2d-27c1-43b9-98ab-efbf04d0b2e8. Taken: the rows, used for both the preview and the result, and saying how many were already here.
- HoneyBook's "Preview import", "10 Contacts will be created" above the import button: https://mobbin.com/screens/845d59ec-f88e-4fe1-acac-ae308822ab2d. Taken: counts before confirming, and a button that names what it does. Not taken: the table of every row with checkboxes.
- Evernote's import settings, a quiet dashed drop area with one line on what is converted: https://mobbin.com/screens/8c79fcff-5135-4dbc-af4a-282970dac0f3. Taken: the drop area and the plain line about Markdown.
- Superhuman Docs' Notion import, which accepts an unzipped folder: https://mobbin.com/screens/cbed442d-3e68-424c-9f15-e43fd4b8a643. Taken: a folder, not a zip.
- Klaviyo's "Completed with errors", which keeps what was skipped in view after the import: https://mobbin.com/screens/0bcc5375-69fe-4eda-91f6-8b28ca3a5e8b. Taken: the lists stay on the result.
- Airtable, with Import low in the sidebar: https://mobbin.com/screens/741986d0-72f2-43de-a5c5-a0cf561095a3. Taken: a footer item, not a section.

## Rejected

- **A modal wizard with a step bar** (HubSpot https://mobbin.com/screens/43da7e89-87a0-40fe-9f27-4653727fa495, Pipedrive https://mobbin.com/screens/3eedf784-de2e-42c0-b9d6-a768348986dd). The flow has one decision, so a page with three states is enough.
- **Field mapping and per-row tables** (Airtable, HoneyBook). A vault has one shape, so there is nothing to map, and a table of thousands of notes hides the counts.
- **Illustrations and coloured status badges** (Salesforce, Square). The base has no colour by design.
- **A YAML library.** Only `title`, `tags` and `kind` are read, in the shapes Obsidian writes. A small reader does it, and the rest stays as text in `frontmatter`.
- **Overwriting notes that are already here.** The writer's edits would be lost.
- **Placeholder notes for missing links.** Hone never adds a note by itself.
- **Raising the server action body limit.** Batching works for any vault size.

## Not built

Images and other attachments. A live link to a folder. Export (card 11). Tags and links inside 4-space indented code are still read, because Obsidian notes often indent list items that far.
