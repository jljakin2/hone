# 0036 Loose ends

**Chosen.** Notecards gets a "Show" control, beside kind and tag, with "All notes" and "Loose ends", kept in the URL as `show=loose-ends` and combinable with the other filters. A loose end is a filed note with no row in `note_links` on either side and none in `piece_notes`. The database does the filtering: the note query embeds both link sides and `piece_notes` and keeps only notes where each is null, ordered by `updated_at`, oldest first. Each row is the Notecards row, with "Untouched for 3 weeks" in place of the date made, a count above the list, and a delete button per row that hides the note at once and offers the six-second undo the note page already uses (`deleteNote`, `restoreNote`, then `dropNoteImages`). Opening a row goes to the note page, where it is tied back. No migration, no new table, no new dependency.

**Rejected.** Loading every note and filtering in the browser. A separate page or tab bar: one more view over the same list is enough, and the select matches the controls already there. Bulk select and "Delete forever", as in Otter's trash: each loose end deserves a look, and one delete at a time keeps the undo simple. Any sorting or labelling of which thinking is wrong: Hone only lists the writer's own notes (the one product rule).

**Why.** The owner does not review dead branches or old thinking often enough. Showing what is tied to nothing, and for how long, lets them tie it back or let it go.

**References (Mobbin).** Zoom Notes list, "All notes · Recent · Trash": one more plain view over one list, taken as a select styled like the existing filters. Evernote notes list: a quiet relative time under each row, taken for "Untouched for". Otter trash with bulk checkboxes: not taken.
