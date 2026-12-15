# 0007: Start a piece: ideas

Date: 2026-12-15. Card 7.

## Chosen

- **Three tables, each in a workspace.** `pieces` holds the working claim, which may be empty, and who started it. `piece_ideas` holds the writer's loose ideas, one line each, with a position. `piece_notes` holds the notes gathered for a piece. Ideas and gathered notes reach the piece, and gathered notes reach the note, through composite foreign keys on the workspace, as `note_tags` and `note_links` do, so nothing joins two workspaces. Deleting a note takes it out of every piece; deleting a piece takes its ideas and gathered notes. Row-level security by membership, as in 0004. Members may change only a piece's claim and edit time, and an idea's words and place. There is no update on gathered notes and no delete grant on pieces or gathered notes yet: nothing in this card removes them.
- **Essays is now a live section.** `/essays` lists the writer's pieces, the one last changed first: the claim, or "No claim yet", over a muted line of idea and gathered-note counts and the date. "Start a piece" sits at the top right, as Linear's projects list has its new-project button.
- **Starting a piece asks for a first guess and never blocks.** `/pieces/new` is one large field labelled Claim and a Start button. The field may be left empty. Enter starts the piece. The piece opens on Ideas with the cursor in the blank idea row, or in the claim if there is none.
- **The piece screen is a layout with the step bar and the claim pinned at the top,** so every later step sits under the same header. The step bar numbers the four steps. Ideas is underlined as the current step; Gather, Arrange and Write are muted and marked as not ready, with no links and no screens behind them. The claim is edited in place on every step. It saves when the writer presses Enter or leaves the field, says "Saving…" and then "Saved", and keeps the words if saving fails. Line breaks become spaces: the claim is one line, however long.
- **Ideas are one column, one line each, with a blank row at the end.** Enter in the blank row adds the idea and leaves the cursor there for the next. Enter in an idea moves to the next one. Leaving an idea saves it; emptying it removes it. Move up, Move down and Remove sit over the end of each row, shown on hover and focus and always on a touch screen. Alt with an up or down arrow moves the idea the cursor is in.
- **Notes open from Ideas.** The gathered notes are listed under the ideas, read-only, each opening its note. Under them, "Open a note" searches the writer's own note titles as they type, so a note that sparked the piece can be opened even when nothing is gathered. A note opened from a piece carries `?piece=` and shows "Back to the piece" with the claim beside it.
- **Two stones start a piece.** "Pick two to start a piece" in the stepping stones heading turns every stone, this note included, into a toggle. The note's own stone is named "This note: <title>" while picking. A picked stone gets a heavy outline and a tick; a far stone fills and gains a ring. Not colour alone. Once two are picked the others are disabled until one is put back. A bar under the map says how many are picked, with "Start a piece from these" and Cancel; Escape cancels and puts the focus back on the toggle. Outside picking, stones are links as card 5 left them. The new piece has no claim and the two notes gathered, and opens on Ideas with the cursor in the claim.
- **Two database functions do what must happen whole.** `start_piece_from_notes` checks that both notes are in one of the caller's workspaces and adds the piece with both gathered, or nothing. `reorder_piece_ideas` takes the full new order and refuses a list that leaves out or repeats an idea. Both run as the caller, so row-level security still decides. A trigger moves the piece's edit time when an idea changes, so the Essays list stays in order; it runs as its owner, in the `private` schema, because deleting an account deletes its ideas from a role that cannot touch pieces.
- **Nothing typed is lost to a quick exit.** Next.js sends server actions one at a time, so ideas typed while one is saving wait and then go together in one `addIdeas` call. While anything is saving, or an idea failed to save, closing or reloading the page asks first. Ideas that failed stay listed and Enter tries them again. The claim saves whenever the writer has edited it since the server last took it, not by comparing with what the page first showed, which can be older than a save still on its way.
- **A failed save puts things back.** If removing or moving an idea fails, the list returns to how it was and says "That didn't save. Try again." The same message shows when the request itself fails, so no button stays stuck.
- **No assistant.** Nothing suggests, writes or rewrites the claim or an idea, and the note search lists nothing until the writer types.

## References (Mobbin)

- Kajabi's broadcast editor, numbered steps in a row with chevrons and the current one underlined: https://mobbin.com/screens/fe0d447c-3047-451a-abb9-9f7f8c0232aa. Taken: numbers, chevrons, the underline. Not taken: its save-and-continue button; the writer moves between steps freely.
- Workable's job wizard, later steps shown muted before they can be used: https://mobbin.com/screens/71728a21-27c0-4992-a4f7-084c3b61bfa7. Taken: unready steps visible but muted. Not taken: the descriptions under each step.
- Dropbox Paper's brainstorm, a goal at the top and an Ideas section under it: https://mobbin.com/screens/f39fa476-9820-4a50-9038-0c4bf6df5b32. Taken: the claim above, ideas below, a placeholder in the next empty row. Not taken: the table.
- Linear's project page, the title edited in place in large type with properties beside it: https://mobbin.com/screens/f63a07dd-3c9b-4e11-bdc1-5d2e92cda790. Taken: a borderless field in large type that is the title and the input at once.
- Linear's projects list and its empty state: https://mobbin.com/screens/fb06f720-0dcd-423f-bba9-83b54701bc4c and https://mobbin.com/screens/3af45bee-f669-4dc7-afaf-e3fb099161f9. Taken: one row per item, a new button at the top right, a one-line empty state. Not taken: the columns of status and dates.
- Dovetail's selection bar, "9 selected" with the action and a way out: https://mobbin.com/screens/c421a8fe-9d59-498f-acff-084db908cc57. Taken: a count of what is picked beside the action and Cancel. Not taken: floating it over the page; it sits under the map.

## Rejected

- **Creating an empty piece the moment "Start a piece" is pressed.** Every abandoned click would leave an empty piece, and there is no way to delete one yet.
- **Requiring a claim to start.** A first guess is invited, never demanded, and a piece started from two stones has none.
- **Picking stones with a click and opening them with a double click, or with checkboxes on every stone.** A double click is not keyboard reachable and is easy to trigger by mistake; checkboxes crowd a map that already fits six labels at phone width. A separate picking mode keeps "click opens the note" from card 5.
- **Drag to reorder ideas.** Two buttons and a key move an idea one place, which is all a short list needs, and they work from the keyboard.
- **Autosaving the claim on every keystroke.** As in 0004: saving when the writer finishes is honest until shared workspaces bring conflict handling.

## Not built

Deleting a piece. Gather, Arrange and Write, and adding or removing gathered notes by hand (card 8).
