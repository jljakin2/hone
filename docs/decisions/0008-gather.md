# 0008: Gather

Date: 2026-12-15. Card 8.

## Chosen

- **Gather is the second live step.** `/pieces/[id]/gather`. The step bar's built steps are now links, Ideas and Gather, and the writer moves between them freely; Arrange and Write stay muted and marked as not ready. The bar reads which step it is on from the address. The claim stays pinned and editable, as on Ideas.
- **Three columns on a wide screen, as `docs/design.md` sets out.** Left: the writer's own tags, by name, each with a tick box and how many notes are under it. Middle: "Add a note by title", then the notes under the ticked tags. Right: what is gathered, with its count, then the stepping stones. At `lg` the right column moves under the middle one; on a phone everything stacks in that order. Only this step widens the piece; Ideas keeps its one centred column.
- **Ticked tags live in the address** (`?tag=…&tag=…`). The notes under them are read on the server, so a ticked set survives a reload and Back, and no list of every note is sent to the browser. The notes are every note under any ticked tag, by title, each once. A tag that is gone is simply not ticked.
- **Any note can be added,** including ones with no tag: "Add a note by title" searches the writer's own titles as they type, as "Open a note" does on Ideas, and picking one adds it. Notes already gathered are left out of the results; if they were all that matched, it says "Already gathered."
- **Add, then "Added".** Each note under the ticked tags has an Add button; once gathered it shows a tick and "Added" instead, so it cannot be clicked twice. Taking a note out happens in the Gathered list, with Remove on each row. A note's title opens it, and "Back to the piece" returns to Gather with the same tags ticked.
- **The stones are card 5's map, centred on the piece.** The piece, by its claim or "No claim yet", sits in the middle; the gathered notes are the near ring, the one gathered last first; the notes they link to, that are not gathered, are the far ring. The map moves as soon as a note is added or removed, with the list; links out from a just-added note appear once the save is back. Every stone opens its note. Nothing is added from the map. The map is drawn by one `StoneMap` component, taken out of card 5's `SteppingStones`, which keeps its picking and its tests unchanged.
- **Saving is quick to see, safe to repeat and hard to lose.** An add or a remove shows at once. Next.js sends server actions one at a time, in order, so an add and a quick remove land as clicked. Adding uses insert-or-ignore on the pair, so a double add keeps one row; removing a note that is already out removes nothing. While anything is saving, closing or reloading the page asks first (card 7's `attempt`). If a save fails, the list goes back to how it was and says "That didn't save. Try again."
- **Two small migrations.** Members may now delete rows of `piece_notes` in their own workspace, and card 7's trigger that moves a piece's edit time runs when a note is gathered or removed, so Essays keeps the piece just worked on at the top. It does not run when deleting a note takes it out of pieces by cascade: the writer did not work on those pieces. There is still no update on gathered notes.
- **Hone suggests nothing here.** No ranking, no "you might want", nothing added unasked. The section for Hone's suggestions is not built; it comes with the suggestions card.
- **The tick box is shadcn's Base UI checkbox,** added by hand from the shadcn repository because the CLI's registry could not be reached from this session.

## References (Mobbin)

- Canny's changelog filters, a column of tick boxes on the left of the list: https://mobbin.com/screens/2c6b438e-5b00-44f2-aa82-e3a05ed47c67. Taken: tags as a plain column of tick boxes beside the list. Not taken: grouping filters under headings.
- incident.io's type filter, a searchable list of tick boxes: https://mobbin.com/screens/5ef4cdae-21ec-45a6-9922-eec0854b44ff. Taken: one line per option, box first. Not taken: the dropdown; the tags are always in view.
- Upwork's "Add profile highlights", a list to pick from with a "Highlights (2/4)" panel beside it and a remove on each: https://mobbin.com/screens/c5cd2de8-0fe5-455a-ba12-026f3c90b5d3. Taken: what is picked listed beside, with its count and a remove per row. Not taken: the dialog and the limit.
- Mindtrip's "Add to trip", where "+ Add" turns into "✓ Added": https://mobbin.com/screens/7be2b172-b0ae-4367-877e-c831b82b4ce6. Taken: the button becoming a quiet "Added" with a tick. Not taken: image cards.
- SoundCloud's track picker, a row per item with an add control at the side: https://mobbin.com/screens/55e1c540-9ed0-49e2-9873-dba024ea7d0d. Taken: one row per note, the action at the end.
- Braintrust's tag filter with a search field over the tags: https://mobbin.com/screens/f058a234-117b-458c-8a05-8c516f718826. Not taken: searching the tags. The owner's tags fit in a column; searching notes by title is what reaches untagged notes.

## Rejected

- **Sending every note to the page and filtering there.** Instant, but the database returns at most a thousand rows by default and the owner's vault may be larger.
- **A toggle on each row (Added → Remove).** One place to take notes out, the Gathered list, is easier to see and to test; the row only says it is added.
- **Adding from the stepping stones.** The card asks for stones around what is gathered; adding from the map can come later as a writer's action if the owner wants it.
- **Matching every ticked tag (and) instead of any (or).** Ticking another tag would show fewer notes, the opposite of widening the search; "the notes under the ticked tags" reads as any of them.

## Not built

Suggestions from Hone on this step. Arrange and Write.
