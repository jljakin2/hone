# 0019: The inbox as a table

Date: 2026-12-16. Sent back by the owner after #96, which made the inbox a loose wall of cards with the capture always open on top: "I certainly don't want to see cards after I created something. It should still be an organized table with a button to add something and that 'something' can be the non linear intake form thingy." This record replaces the presentation chosen in 0015. 0015 stays in place for everything under the surface: no save step, words and images kept in the browser until saved, retries, link previews, images, sign-out and the data.

## Chosen

**A table, newest first.** One row per capture, with three columns: the capture, its marks, and when it was added. The capture column shows the writer's own title, or else their first line. A capture with no words is named by what it holds ("Image", in muted type), never by a title Hone makes up. The marks are small link and image icons, with words for screen readers ("Has a link", "Has 3 images"). The date shows the time today, the day and month this year, and the full date before that (the month and year on a phone, so it is never cut off), with the long date on hover. The table's layout is fixed: the words take what the marks and the date leave and are cut short, so a phone never scrolls sideways. On a phone the header row is hidden and the same rows read as a list. Hairline separators only, no cards and no fills. The whole row takes the hover state and the focus ring.

**Add, or N, opens the capture.** The capture is the same free-form capture as before: words, a pasted link, and a pasted, dropped or picked image in one box, with nothing to fill in order. It now sits in a dialog. The dialog sits near the top of a computer's screen and docks to the bottom of a phone's, above the keyboard and under the thumb. (Changed by 0021: on a phone it is a near full-height drawer, on a computer a roomier dialog, and adding an image is a labelled button at its foot.) Escape, Cmd or Ctrl and Enter, a click outside and the close button all end it the same way: it closes, and what was in it is the top row in the same frame, with the saves following behind. A capture closed with nothing in it makes no row and sends nothing. An image still uploading when the capture closes stays in its row and finishes. A drop anywhere on the page while the capture is open joins it. With it closed, a paste or a dropped image is a row of its own, as before. The only words in the dialog besides the writer's are the hint "Esc to close · ⌘↵", or "Ctrl+Enter" off a Mac, on a computer. Nothing tells the writer that saving happens.

**N and New note, on any page.** The capture lives in the app frame, not the inbox page, so N and New note open it in place wherever the writer is, with no page change. What it catches lands in the inbox, and the sidebar's count goes up at once; the server's count follows once the save lands. `/notes/new` and the home screen's New note go to `/inbox?new`, which opens the capture on arrival. From the moment N is pressed until the capture's field has the cursor, every key is held and then typed into it in order, Escape and Cmd or Ctrl and Enter included, so nothing typed after N is lost while the capture opens or the last one is still closing. The early-N script in the page's head holds the keys after an N pressed while the page loads in the same way. Rejected: keeping the capture on the inbox page and sending N there, which took a page change before the writer could type and lost the first letters.

**A row opens its capture.** A click anywhere on a row, or Enter on it, opens the capture's own page, `/notes/<id>`. There it is worked on and filed with a kind, as picking up a card did. That page is unchanged by this card. A capture just made opens once its save, and any image on its way, has landed; the row shows at once that it is opening. One the server has not taken, because it is still retrying or was refused, opens back in the capture instead, so its words can still be worked on.

**Empty and loading.** An empty inbox is one quiet row in the table: "Nothing in the inbox." and "Press N to catch a thought.", with Add above it. There is no illustration. While the rows stream in, three still placeholder rows hold their place.

**Speed.** Nothing the writer does waits on the server. A unit test holds back every save and upload and requires N to open the capture, a closed capture to be the top row, a pasted image to show in it and a clicked row to show it is opening, all before any save answers. The browser suite does not time them: timing checks there were moved out for flakiness when the suite was cut to 34. A new row has no animation, and the rows below it only move down.

**Components.** shadcn Table, Dialog and Kbd. The registry host could not be reached from the build machine, so they were taken from shadcn's own source for the base-ui "nova" style, with its classes written out. The table has variants for a fixed layout, a still row, quiet cells, a message cell and text alignment. The dialog has a `quick` variant for quick entry. The Ctrl ↵ hint in the write step now uses Kbd too, because the lint does not allow a bare `<kbd>` once Kbd exists.

## References (Mobbin)

- Linear, issue lists (b230cf2f, 297b699f, ab156146). Taken: one dense row per item, with the title at the left, small marks, the date at the far right, hairlines and no card chrome. From ab156146's "Issue created", taken: a new item lands in the list with no step between. Not taken: status and priority icons, labels and group headers. The inbox has none of these.
- Notion, table view (fb9142f9, fffb95e6). Taken: a quiet header row over plain rows, and adding new rows from the table's own bar. Not taken: column menus, property chips and checkboxes.
- Linear, new issue (ffa2e456). Taken: a dialog near the top of the screen with one large free text area and a close button at the top right, closed with Esc. Not taken: the property pills and the "Create issue" button. Closing is enough.
- Todoist, quick add (da093dfa, f4ee896d). Taken: a small box over the list, with the list still in view behind it. Not taken: reading dates and priorities out of the words.
- Linear Mobile, inbox (c867a56f); Cursor (5376af98) and ChatGPT (aecddf35) lists on iOS. Taken: on a phone, a row is a title with its date beside it, and the composer sits at the bottom.
- Readwise Reader, Raindrop, Things and Height were searched for. Mobbin returned other apps' screens, not theirs.

## Rejected

- **Cards, a wall or a grid.** The owner does not want to see cards once something is in.
- **The capture always open on the page.** It took the top of the inbox and made the list hard to scan.
- **Expanding a row in place.** A growing editor inside the table moves every row under it.
- **A side sheet.** A sheet is for working on something, not for catching a thought.
- **A Save or Create button in the capture.** Closing it is the end, whichever way it is closed.
- **Telling the writer that their words are kept.** By the juicer rule they never need to know.
- **Filing with a kind from the table.** That stays on the capture's own page, which the note card is reworking.

## Not built

Moving between rows with the arrow keys or J and K. Choosing several rows at once. Filing or deleting from a row.
