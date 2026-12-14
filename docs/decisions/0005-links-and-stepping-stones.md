# 0005: Links and stepping stones

Date: 2026-12-14. Card 5.

## Chosen

- **One table, `note_links`, with each pair stored once.** A link has no direction and no type (`docs/product.md`), so a row holds `note_a` and `note_b` with a check that `note_a < note_b`. That one check refuses a note linked to itself and a second row for the same pair the other way round; the primary key refuses the same row twice. Both notes reach `notes (id, workspace_id)` through composite foreign keys, as `note_tags` does, so a link cannot join two workspaces. Deleting a note deletes its links.
- **Row-level security by membership,** as in 0004: members read, add and remove links in their own workspace. There is no update grant; a link is removed and made again. Signed-out visitors get nothing.
- **"Tie it back" sits under the note.** A field labelled "What does this remind you of?" searches the writer's own note titles as they type, leaving out this note and the notes already linked. Picking one links it. Under the field, the linked notes are listed, each opening its note and each with its own Unlink button. Hone suggests nothing: no list appears until the writer types.
- **The field never holds a value.** Card 4's tag picker lost every tag when Escape cleared a Base UI combobox. Here the combobox's value is always empty, so Escape, Backspace and leaving the field have nothing to clear. A link comes off only through Unlink. A browser test presses Escape and Backspace and checks the database.
- **Stepping stones are plain SVG lines under positioned links.** No graph library. This note sits in the middle as a heavy-outlined pill. Linked notes sit on a ring around it as outlined pills carrying their titles. Their own links sit on an outer ring as small hollow stones, named on hover and focus by a tooltip and to screen readers by the note's title. Lines to the near ring are solid and lines out to the far ring are dashed. Size, outline and line style tell the rings apart, not colour. Every stone but the middle one is a link, so it is reached with Tab and opened with Enter.
- **At most 6 near and 12 far stones,** with "+N more linked notes" and "+N more one step further" under the map. The full list of links is in "Tie it back". Far stones are counted through the six near stones on the page. The ring sizes and label widths were found by checking every count against every place on the far ring, in boxes from 288 to 400 pixels, for overlap. Eight near stones left about nine characters of each title, so the cap is six. Five sit on six places, and four sit on the diagonals, because that keeps labels off the sides, where the far ring is. A browser test checks the caps, no overlap and the label width at 1440, 390 and 320 pixels.
- **Desktop and phone.** At `lg` and up, the note page is two columns: the note and "Tie it back" on the left, the stones in a 22rem column on the right that stays in view. Below that, the stones come after "Tie it back" at full width, up to 24rem, still square.

## References (Mobbin)

- Cofounder's map, one item in the middle with a ring of small labelled pills joined by lines: https://mobbin.com/screens/0cc3d046-e62b-43e4-a2f9-0dfbf9b49935. Taken: pills on a ring and thin lines. Not taken: icons on each pill, and its dashed circles.
- Fabric's keyword map from `docs/design.md`, an item in the middle with labelled connections around it: https://mobbin.com/screens/ce2891c8-990e-40b4-85d8-86bc001c0f0b.
- Plane's "Link pages to", a search field that finds pages to link: https://mobbin.com/screens/2f172208-9dff-4448-9784-c71e8360b7bc. Taken: search as you type. Not taken: the dialog and the checkboxes. The field sits on the page, and one pick is one link.
- Evernote's "Linked from" line under a note's title: https://mobbin.com/screens/032c4032-d4dd-4471-89a4-e1c39c6e68e2. Taken: links as plain titles that open the note.
- Reflect's right column beside the note: https://mobbin.com/screens/de239edb-4b71-4137-b2ef-2e4ff183ba53. Taken: a quiet side column with a small heading.

## Rejected

- **A graph library** (force layout). A local map of at most 19 stones is laid out by a small pure function that tests can check. A force layout moves on every render and can still overlap labels.
- **Eight near and sixteen far stones,** the first suggestion. At phone width eight labels shrank to about nine characters each.
- **Storing both directions of a link.** It doubles the rows and lets the two copies disagree.
- **Searching the body as well as the title.** Full-text search does not match a word as it is being typed. Title search is what "find a note I remember" needs. Body search can come with the search card.

## Not built

Starting a piece from two stones (card 7). Moving tags under the stones, where `docs/design.md` puts them: the tags stay where card 4 put them.
