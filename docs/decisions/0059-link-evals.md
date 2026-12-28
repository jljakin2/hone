# 0059: Evals for suggested links

- **Chosen:** `pnpm eval` runs the finder of 0056 over a set of notes and counts what it picked: the hidden partner in the first three, suggestions per note, notes that rightly got nothing, seconds, tokens and cost. `evals/README.md` gives the commands in order.
- **The app's own code is what runs.** The harness imports `pickNotes`, `candidatesFrom` and `neverPicked`. For that, `pickNotes` takes the model, reasoning level, task and a place to report, `candidatesFrom` came out of `gatherCandidates`, and `opening` takes a length. The app passes none of them and does what it did.
- **The list of notes is worked out again in memory** from an export, by the rules of `link_candidates`, because the app's is made in the database. A hidden link is taken out of both notes' text too, where a vault wrote it. Only a full ask is measured, and no daily ask is taken.
- **Two kinds of set.** Hold-out: each of the writer's links hidden once, a fifth set aside by seed as the final test, with the notes left unlinked (0058) as the ones that should get nothing. Unlinked: 60 primitives whose suggestions the writer labels right, loose or wrong, with a reason and a tag.
- **Nothing of the writer's is committed.** The export, the runs and the labels are under `evals/private/`, which git ignores. `evals/log.md` holds one row of totals a run. A run keeps the ids picked and nothing a model wrote.
- **No model, no cost:** `--dry` uses a stand-in picker on the invented vault in `evals/sample/`.
- **Run by Node itself,** with a 15-line resolver for `@/` (`evals/register.mjs`), so no dependency was added.
- **Rejected:** copying the prompt into the harness (it would drift from the app); an eval framework as a dependency; a throwaway database to run `link_candidates` itself (a later card if the in-memory list is ever doubted); a model that judges the suggestions (the owner judges).
