# 0037 Note sources and pages

Chosen: one nullable `notes.source_page` text column (at most 100 characters) beside the existing free-text `notes.source`, with a column grant for update; the notes policies already cover it. `delete_note` and `restore_note` carry it, so undo puts it back. The note's quiet line gains a "Page" field beside the source; the source field suggests the workspace's own sources (distinct, case-insensitive, last used first) as the writer types, through a Base UI Autocomplete wrapped in `src/components/ui/autocomplete.tsx`. A plain page number shows "p. 42", a plain range "pp. 12–14"; anything else (a chapter, a timestamp) shows as written.

An essay's pinned header gains "Sources": a Sheet listing the gathered notes under their sources, A to Z, each note with its page and a link, and those with no source last under "No source yet". "Copy sources" copies only the sourced groups as plain text: the source, then "- note title (p. 42)" lines.

The vault import reads `source:` and `page:` (one plain value each) into the two columns; the export writes them only where the frontmatter does not already say so, so an imported note goes back byte for byte. A source taken off in Hone is left in the frontmatter and listed as coming back.

Rejected: a sources table, for now. Free text plus suggestions covers picking a source used before without a second place to edit it.

Rejected: citation styles, formatted citations, fetching a source's details. Hone only arranges the writer's own text (the one product rule).

References (Mobbin, searched by the coordinator): Evernote's two-field "Text / Link" popover, taken as the Source / Page pairing; Gemini Notebook's Sources column beside the work, taken as the plain list beside the essay; Grammarly's Citation Finder with style picker and "Insert in-text citation", not taken.
