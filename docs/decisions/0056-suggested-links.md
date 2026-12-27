# 0056: Suggested links

- **Chosen:** in a note's details, under its links, Hone offers up to three of the writer's own notes, shown as themselves. The writer adds or dismisses each.
- **Only when asked.** Opening a note never asks. Picks already kept for it show at once; with none kept there is only "Suggest links", with or without links. A press asks, and so does a page whose purpose is suggestions, by the `asked` flag.
- **A model picks them** (the owner's choice, after the first build only repeated his own search). It reads the start of every note but sources, up to the 2,000 latest changed, and the open note, and answers with their numbers.
- **No text is generated.** An answer holding anything but numbers, or one refused or cut off, is thrown away whole. Hone never shows, stores or logs what a model wrote, and gives no reason or score. `suggested-links.test.ts` holds this.
- **Any model.** It is called with the Vercel AI SDK through Vercel AI Gateway. `linkModel` names it, `gatherCandidates` chooses what it sees, and `findSuggestedLinks` is the one door to both.
- **What leaves the project,** only when the writer asks and something has changed since the last ask: the open note and the notes it may pick from, to the Gateway and a provider that does not train on them.
- **Picks are kept** in `link_picks`, and one shows on both notes. While any are kept there is no asking again. After that, a note whose text has not changed is asked about only against the notes that have. Adding and dismissing ask nothing.
- **Asking is slow and costs money,** so it is a plain route beside the page's other actions, given up after 20 seconds, and the database allows 100 a day for each workspace. One the model does not answer is given back, by a ticket only the server holds.
- **With no model** (no key, no answer, no asks left, no tables yet), an ask is answered by `suggest_links`, which finds them by a rare tag shared, a link two steps away, or two different signals together. If that finds none, Hone says suggestions didn't load, never that there are none, and a press asks again.
- **Never offered:** the note, what it is linked to, its source or what came from it, and what was dismissed on it (`link_dismissals`, one way, kept through a delete and its undo).
- **References (Mobbin).** Obsidian's backlinks pane, Jira's linked work items, Tana, folk, Voicenotes and Canny: a folding section, each note's own opening, a quiet dismiss with an undo.
- **Rejected:** embeddings (closest in wording is not the connection he would miss, and every save would send a note out); one provider's own library; showing why a note is here; a dialog, coloured buttons, a chat sidebar.
