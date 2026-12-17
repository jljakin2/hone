# 0016: A note saves itself

Date: 2026-12-16. The note page still had a Save button, a boxed "Body" field, and a delete dialog. It read like a form, not like a note. The owner's principles from the inbox (0015) hold here too. The juicer rule means no on, no off, no save and no modes. Nothing waits on the server.

## Chosen

**No Save button.** Typing in the title, source or words saves 300 ms after the last key; a kind change saves at once. Saves use the same pattern as captures, moved into `src/lib/kept-store.ts`. Captures still go through `capture-store.ts` unchanged.

Until a save lands, the whole note is kept in localStorage under `hone:note:<user>:<workspace>:<id>`. The page puts that copy back when it opens. Any copy left over is sent when the app frame opens, so an edit made just before the tab closed still lands. Saves run one after another per note, and a save that a newer one has overtaken is skipped. A failed save retries from 2 s, doubling to 30 s. Signing out forgets every kept note. Only the signed-in writer's copies are put back.

Leaving the page, hiding the tab and unmounting all send what is waiting. When the writer leaves a note, the page asks the router to refresh once its saves have landed, so the pages kept for Back show the new title too.

**A route, not a server action.** Saves go to `POST /note-save` with `fetch` and `keepalive`. Next.js runs server actions one at a time, and a navigation waits behind them, so a held save would hold the writer on the page. A route also lets a save go out as the page closes. The route:

- takes requests only from the site's own origin;
- checks the whole note's shape;
- refuses a save if a different writer is now signed in.

An empty title is never sent: the note keeps the title it had. The writer sees "Needs a title" only after they leave the title empty and move on.

**The frame comes first.** The note page's frame is the Suspense fallback, so it sits in the page's prerendered shell and shows the moment a note is opened, before its data. It includes the columns, the title's place with the "…" beside it, and the line under it. If this browser kept a copy of the note, that copy shows in the frame at once. The placeholder does not pulse. Unit tests show the frame is the page's fallback and that an edit, a link, a delete and its undo show before the server answers. The browser suite holds no timing checks (#120).

**No save status unless a save is failing.** A failing save shows the inbox's "Not saved yet. Retrying." A save that trying again cannot fix shows why, in the inbox's wording, and is marked as refused in the browser beside the words. A refused copy is never sent again when the app opens. Words refused as too long come back when the note's page opens, with the reason, and are sent again only after the writer edits them. Words for a note that has gone stay on the page they were typed in, with the reason, so the writer can copy them out, and are let go when the writer leaves that page. If no page is showing them, they are let go at once. Examples are "Too long to keep as one note. Split it." and "This note is gone, so these words were not kept."

**Reads like a note.** The title, as a heading, and the words, as plain text with no box and no "Body" label, sit at reading width. Kind, source and date sit on one quiet line under the title. The kind is a quiet select. The source is an inline field as wide as its words, with a box only when pointed at. Where the page has room, the stepping stones and the tags under them sit in a right column. Elsewhere they come after the words, which start on the first screen of a phone.

**Delete is in a "…" menu, with undo and no question.** Delete hides the note in the same frame and offers "Note deleted. Undo". The six seconds start once the delete has gone through, so a delete that fails is always said. After that, the page goes to Notecards. Words typed after an undo, while the note is still on its way back, are sent again once it is back.

`delete_note(note)` deletes the note and hands back a snapshot of everything that goes with it:

- the row;
- tags;
- links;
- image rows;
- the piece notes, board cards and arrows;
- the paragraphs that named it. Putting those back goes through `note_restore.retie_paragraphs`, a definer function alone in a schema the API does not expose, so members hold no update on a paragraph's note.

The snapshot also keeps an imported note's vault path and frontmatter. If a save was still failing when the note was deleted, an undo sends those words again.

`restore_note(snapshot)` puts it all back in one transaction, so it either all comes back or none does. Both are `security invoker`, so row-level security still applies. A second account can neither delete the first's note nor restore it into the first's workspace. If a second account plants the snapshot in its own workspace, it carries none of the first account's tags or links. R4 in `e2e/rls.spec.ts` shows this; R14 shows a full restore and R15 a restore that fails whole. Image files are removed from storage only once the undo has run out.

**Stepping stones stay a local graph, and carry every title.** 0005's radial map cut titles: in a 22rem column, a 60-character title needs about half the width on two lines, and five such labels around the middle overlapped. A first fix turned the stones into a tree under this note. The owner sent that back: `docs/product.md` asks for a local graph, with this note in the middle and its links two steps out, and the tree only repeated "Tie it back" in another shape. So the graph came back, and the room changed instead of the labels.

- **The shape.** This note sits in the middle. The notes linked to it take turns on its right and its left, joined to it by solid curves. The notes one step further hang below the near stone that reaches them first, set further out on the same side, joined to it by a dashed line, as small hollow stones with a quieter label. A key under the map says which line is which. A faint dot grid marks the canvas.
- **The labels.** Each title wraps to three lines of 9rem, which holds about 60 characters; a title with no spaces, such as a web address, breaks anywhere, and so does its tooltip. A longer title is cut there with "…" and named in full on hover, by focus and to screen readers. The layout is a pure function, `placeStones`, as in 0005; no graph library. Each side is a stack centred on this note, so no two stones can meet, and the map grows taller, not wider, as stones are added. Stone heights start as a guess from the title and are then measured in the browser, so a title that wraps further than guessed still gets its room.
- **Where it sits.** The map is 552px wide. The words keep their 46ch (506px), and the gap is 40px, so the map sits beside the words, sticky, wherever the page is at least 1100px wide. A container query reads the page's width, not the window's, so this holds with the sidebar open or shut. With the sidebar open, that is 1440 and up. Below that, including 1280 with the sidebar open and 1024, the map comes after "Tie it back" at full width, centred. On a phone it is a canvas that pans sideways, opens centred on this note, and fades at its edges.
- **The caps** stay at six near and twelve far. Gather uses the same map; in its 20rem column, the map pans.

A8 in `e2e/links.spec.ts` builds a map with five near stones and eight far ones, all titled with 45 to 60 characters, and checks at 1440×900 and 390×844 that no label is clipped or runs past three lines and no two stones overlap. Saving through leaving, reloading, closing and going offline is A7 in `e2e/notes.spec.ts`; the note's layout is checked in A18. `src/lib/notes/stones.test.ts` checks, for the layout itself, that no two boxes meet at 3, 5, 5 + 8 and 6 + 12 stones.

**Linking.** The field says "Link a note…" and sits after the linked notes. It finds matches as the writer types. It also finds untitled inbox captures by their first line (issue #82). An added link shows at once.

## References (Mobbin)

For the graph:

- Higgsfield, memory map (a3d3e8d1). Taken: one thing in the middle with quiet spokes out to its labels, and nothing else on the canvas.
- Voicenotes, mind map (129a75eb, c3dde9eb). Taken: branches to the left and right of the centre, with whole labels that stack instead of overlapping. Not taken: colour per branch.
- Cofounder, map (5d9041a5). Taken: dashed lines for the outer step. Not taken: a fixed ring, which crowds once labels grow.
- Imprint, iOS (2e880805). Taken: solid lines for close links and dashed for further ones, with a dot and a label beside it.
- Obsidian, iOS graph view (fe673348). Taken: on a phone, the graph is a canvas that pans. Not taken: the settings panel and the physics.
- Mural, canvas (a53a2d56). Taken: a faint dot grid as the ground. Nothing else.
- Reflect, Heptabase and Capacities have no graph screens on Mobbin.

For the page:

- Linear, project page (f63720fa, f4cd410f). Taken: the title as plain heading text, and properties on one quiet line under it. Not taken: the long property panel.
- Notion, page (e7603296, ff1d684c). Taken: no Save, no box around the words, and "…" in the corner for page actions.
- Reflect (fdacd3ac, ffa1dad4). Taken: the backlinks and related notes beside the writing, not under a form.
- Craft, iOS (ab53d035, 8b3bc1ba). Taken: on a phone, the title and words start at the top of the screen.
- Bear, iOS (f8108d94, ef6ca3d8). Taken: plain text that is the page itself; the tags sit away from the words.
- Superhuman Docs (f45b0f9c, 007c3d60). Taken: a quiet "…" menu holding delete.
- Microsoft Loop, restored toast (bb532318). Taken: an undo in place of a question.
- Evernote, note editor (4048bc98). Not taken: the toolbar and the boxed fields.
- Subframe (f10fc37a) and Productboard (5458e827) delete dialogs. Rejected: a question before a delete that can be undone.

## Rejected

- **A Save button, or a "Saved" line after each save.** Both put the save in the writer's thoughts.
- **A server action for saves.** It would hold navigation behind every save in flight.
- **A confirm dialog before delete.** The undo makes the question unnecessary.
- **Restoring a note row by row from the page.** A restore that stopped halfway would leave a broken note; the database function does it whole or not at all.
- **Hiding far-stone titles until hover.** The writer could not read the map.
- **Keeping the radial map from 0005 in its 22rem column.** Its labels could not hold ordinary titles once a note had three or more links.
- **A tree of stones under this note.** It held every title but dropped the graph `docs/product.md` names, and read as a second "Tie it back". The owner sent it back.
- **Shrinking the labels, or the words, to keep the map beside the words at 1280.** With the sidebar open, 1280 leaves 430px for the map; it needs 552.
- **A map one column wide on a phone.** About 110px a label would wrap 60 characters onto five or six lines and turn the map back into a list.

## Known limits

- Last write wins across devices: the same note edited in two places at once keeps whichever save arrives last.
- A note one step further from two near notes is joined to the first of them only.
- On a phone the map has to be panned to read both sides.
- Leaving the page during the undo window lets the delete stand. If the tab closes during the window, the note's image files stay in storage with no row pointing to them.
