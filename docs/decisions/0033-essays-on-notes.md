# 0033: Essays on the notes they use, and a plain done mark

Date: 2026-12-20. **Chosen:**

- **One nullable column, `pieces.done_at`.** Empty while in progress. The existing update policy on pieces covers it; only a column grant was added. Marking done leaves `updated_at` alone, so undoing puts the piece back where it was. Pieces are not in the vault, so `done_at` is not exported.
- **"Used in" under "Tie it back"**: the essays that gathered the note, each opening it, with a quiet "Done" beside a done one. Shown only when there is one. An essay with no claim reads "No claim yet", as in the Essays list.
- **Essays as near stones**, squared with a heavy start edge where notes are pills, named "Essay" in the legend; no colour. They share the six near places, keeping up to two of them however many notes are linked; the rest are counted. They cannot be picked to start a piece.
- **Done mark**: one quiet button beside the steps, "Mark done", then "Done" and "Undo". The Essays list groups under "In progress" and "Done" with counts once any piece is done. The sidebar and Home's continue list only pieces in progress.

**Rejected.** A finish step, a dialog, copying the essay into a note, and a status table: the card asked for a plain mark. Coloured status chips (Wrike, Vanta). Essays on their own ring: it would crowd the far stones.

**References (Mobbin).** Linear's issues grouped under "In Progress" and "Done" with counts (d1d26f7d): taken, the headings. PandaDoc's documents list (51e6c048): taken, the quiet status text. Wrike (bc09ec3a) and Vanta (1d6f8bcd) coloured chips: not taken. Evernote's "Linked from" line (032c4032): the model for "Used in". Cofounder's ring map (0cc3d046): the stones.
