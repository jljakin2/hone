# 0057: Not linked yet

- **Chosen:** a page under Views that lists every primitive with no links, in the Primitives list's own rows, with the count beside its title and nowhere else.
- **No links** means none but the one to its own source, as on the note's page, which names the source under the title.
- **Order:** the notes with the strongest candidates first. One database function, `order_unlinked_notes`, weighs the whole workspace at once by `suggest_links`' weights and bar and hands back ids, never a score. Both are written in each, so a change to one is made in the other. A note with nothing to suggest is not put first. On made-up workspaces of 6, 60 and 500 notes it put first exactly the notes `suggest_links` finds something for.
- **Without the function,** or if it takes over 3 seconds, the last changed come first.
- **A note opened from it** says so in its address (`?from=not-linked`). Its details are open, and arriving counts as asking for suggestions (decision 0056): picks already kept are shown, and with none kept the model is asked about that note. Stepping to the next asks for that one. Nowhere else asks without a press. That does not change whether details are left open elsewhere. Under 1280px, and on a phone, details would cover the note, so the suggestions are under its words.
- **Stepping:** two arrows in the note's bar, in the order the list had when it was opened, kept in that tab, past any note linked since. A step replaces the last in the history, so Back is the list.
- **References (Mobbin).** Plane's Intake: the count and the arrows in the bar. Attio's Notes: plain rows. Avec's "Review the rest": the count as the only sign of what is left.
- **Rejected:** Plane's Accept and Decline and its fixed split; Avec's categories; Duolingo's review and Reddit's queue (a game, an approve bar); a count in the sidebar; comparing only the rarest words, which was faster but shared 17 of the true first 50.
