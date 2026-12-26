# 0056: Suggested links

- **Chosen:** in a note's details, under its links, Hone offers up to three of the writer's own notes. The writer adds or dismisses each. On a note with no links they wait behind "Suggest links".
- **No text is generated.** The feature returns only rows of the writer's own notes: the title, the opening and the words, as stored. No reason, score or summary is sent or shown.
- **The finder is one function,** `findSuggestedLinks`, over one database function, `suggest_links`. It adds up shared tags, notes two links away and uncommon words shared, each worth more the rarer it is. A tag on over a fifth of the notes (and on more than five), or one shared word, is not enough by itself. A note's tag names and its source are not counted again as words, since a vault file writes them in its text.
- **Never offered:** the note, what it is linked to, its source or what came from it, and what was dismissed on it.
- **Dismissals** are rows in `link_dismissals`, one way, so a note dismissed here can be offered elsewhere. Deleting a note and undoing it keeps them.
- **Before the migration is applied** the page works, and only asking for suggestions says they did not load.
- **References (Mobbin).** Obsidian's backlinks pane: a second section that folds under the linked notes, with each note's own excerpt. Jira's linked work items: asking is one quiet control among the links, and no result is a plain line there. Tana: a folding heading in the side panel, a calm empty state. folk: the two choices together, dismissing the quiet one. Voicenotes: the quiet row. Canny: an undo after dismissing.
- **Rejected:** a dialog, "select all", coloured buttons, a chat sidebar, side-by-side cards; AI, embeddings and extensions; leaving the note to read a suggestion.
