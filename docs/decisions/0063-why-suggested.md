# 0063: What a suggested note shares

- **Chosen:** each suggestion has one quiet line of at most two facts the two notes share: "Both link to Deep Work", "Both tagged attention", "Both from Range", "Both say “friction”, “cue”". Overrules "nothing says why a note is there" in 0056.
- **Facts, not reasons.** Plain code reads them from the writer's own notes (`shared-facts.ts`). The model still answers with numbers only and is told and asked nothing new; `suggested-links.test.ts` still fails on any prose.
- **Order:** what the writer tied by hand first (a link, then tags), then the source, then words.
- **Words** are written the same in both notes, five letters or more, and not on a short list of ordinary English ones. Those both notes repeat come first. Words already in a named link, tag or source are not said twice.
- **Only what holds for both.** Sources written differently ("Range, p. 4", "Range, p. 9") are named only where one name fits both. A linked capture with no title is not named.
- **Nothing shared, no line.** A model often picks a note for its idea alone, and then Hone says nothing.
- **After the picking.** One query for the notes on offer, given up after one second, so a slow read costs the line and never the suggestions. It changes neither which notes are offered nor their order.
- **Rejected:** a sentence from the model (it would be Hone's thinking); how rare a word is across the vault (a migration, or a query for each word).
