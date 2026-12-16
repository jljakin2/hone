# 0016: A note saves itself

Date: 2026-12-16. The note page still had a Save button, a boxed "Body" field, and a delete dialog. It read like a form, not like a note. The owner's principles from the inbox (0015) hold here too. The juicer rule means no on, no off, no save and no modes. Nothing waits on the server.

## Chosen

**No Save button.** Typing in the title, source or words saves 300 ms after the last key; a kind change saves at once. Saves use the same pattern as captures, moved into `src/lib/kept-store.ts`. Captures still go through `capture-store.ts` unchanged.

Until a save lands, the whole note is kept in localStorage under `hone:note:<user>:<workspace>:<id>`. The page puts that copy back when it opens. Any copy left over is sent when the app frame opens, so an edit made just before the tab closed still lands. Saves run one after another per note, and a save that a newer one has overtaken is skipped. A failed save retries from 2 s, doubling to 30 s. Signing out forgets every kept note. Only the signed-in writer's copies are put back.

Leaving the page, hiding the tab and unmounting all send what is waiting.

**A route, not a server action.** Saves go to `POST /note-save` with `fetch` and `keepalive`. Next.js runs server actions one at a time, and a navigation waits behind them, so a held save would hold the writer on the page. A route also lets a save go out as the page closes. The route:

- takes requests only from the site's own origin;
- checks the whole note's shape;
- refuses a save if a different writer is now signed in.

An empty title is never sent: the note keeps the title it had. The writer sees "Needs a title" only after they leave the title empty and move on.

**The frame comes first.** The note page's frame is the Suspense fallback, so it sits in the page's prerendered shell and shows the moment a note is opened, before its data. It includes the columns, the title's place with the "…" beside it, and the line under it. If this browser kept a copy of the note, that copy shows in the frame at once. The placeholder does not pulse. The latency test opens a note from Notecards and needs the frame within 100 ms.

**No save status unless a save is failing.** A failing save shows the inbox's "Not saved yet. Retrying." A save that trying again cannot fix shows why, in the inbox's wording, and is marked as refused in the browser beside the words. A refused copy is never sent again when the app opens. Words refused as too long come back when the note's page opens, with the reason, and are sent again only after the writer edits them. Words for a note that has gone stay on the page they were typed in, with the reason, so the writer can copy them out, and are let go when the writer leaves that page. If no page is showing them, they are let go at once. Examples are "Too long to keep as one note. Split it." and "This note is gone, so these words were not kept."

**Reads like a note.** The title, as a heading, and the words, as plain text with no box and no "Body" label, sit at reading width. Kind, source and date sit on one quiet line under the title. The kind is a quiet select. The source is an inline field as wide as its words, with a box only when pointed at. On a desktop, the tags and stepping stones sit in a right column. On a phone they come after the words, which start on the first screen.

**Delete is in a "…" menu, with undo and no question.** Delete hides the note in the same frame and offers "Note deleted. Undo" for six seconds. After that, the page goes to Notecards.

`delete_note(note)` deletes the note and hands back a snapshot of everything that goes with it:

- the row;
- tags;
- links;
- image rows;
- the piece notes, board cards and arrows;
- the paragraphs that named it.

The snapshot also keeps an imported note's vault path and frontmatter. If a save was still failing when the note was deleted, an undo sends those words again.

`restore_note(snapshot)` puts it all back in one transaction, so it either all comes back or none does. Both are `security invoker`, so row-level security still applies. A second account can neither delete the first's note nor restore it into the first's workspace. If a second account plants the snapshot in its own workspace, it carries none of the first account's tags or links. `e2e/note-delete-rls.spec.ts` shows this. Image files are removed from storage only once the undo has run out.

**Stepping stones carry every title.** The radial map could not do this. A title of about 60 characters needs about half the column's width on two lines, and five such labels around a middle stone overlap. Smaller rings, taller boxes and outward labels all cut titles once there were three or more near stones.

So the stones now form a short tree. This note is at the top. The notes linked to it sit under it, joined by a solid line. Under each of those sit the notes one step further that it reaches first, joined by a dashed line, as small hollow stones with a quieter label. Every stone has a line to itself, so its whole title shows, wrapped to two lines. A title too long for two lines is cut there with "…" and named in full on hover, by focus and to screen readers. The caps stay at six near and twelve far, and gather uses the same map.

`e2e/note-page.spec.ts` builds maps with three and with five near stones and eight far ones, all titled with 45 to 60 characters. At 1440×900 and at 390×844 (iPhone 13), it checks that every label's scrollHeight is no more than its clientHeight and that no label runs past two lines.

**Linking.** The field says "Link a note…" and sits after the linked notes. It finds matches as the writer types. It also finds untitled inbox captures by their first line (issue #82). An added link shows at once.

## References (Mobbin)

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
- **Keeping the radial map from 0005.** Its labels could not hold ordinary titles once a note had three or more links.

## Known limits

- Last write wins across devices: the same note edited in two places at once keeps whichever save arrives last.
- A note one step further from two near notes hangs under the first of them only.
- Leaving the page during the undo window lets the delete stand. If the tab closes during the window, the note's image files stay in storage with no row pointing to them.
