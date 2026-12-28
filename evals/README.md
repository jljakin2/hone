# Evals for suggested links

A harness for measuring the finder that suggests links (`src/lib/notes/link-model.ts`). It asks the finder about notes whose answer is known, or that you will judge, and counts what came back. It records which notes were picked and nothing a model wrote.

Everything of yours goes under `evals/private/`, which git ignores: your notes, what was picked from them, your labels. Only `evals/log.md` is committed, and it holds totals only.

## The commands, in the order you will use them

1. **Try it on the sample.** `pnpm eval run --dry` runs over the invented vault in `evals/sample/` with a stand-in picker: no model, no network, no cost. Its scores mean nothing; it shows the harness works. Drop `--dry` to ask the real model about the sample.
2. **Export your vault.** `pnpm eval export --workspace <id>` reads your notes, links, dismissed suggestions and notes left unlinked into `evals/private/vault.json`. It only reads. It needs `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SECRET_KEY`.
3. **Build the sets.** `pnpm eval sets` writes three files beside the vault:
   - `holdout-dev.json`: each of your links hidden once, one of its two notes asked about, the other the expected pick. With them, the notes you left unlinked, which should get nothing. Use this one while you change things.
   - `holdout-test.json`: a fifth of the same, set aside. Run it once, at the end, on the setting you chose.
   - `unlinked.json`: 60 primitives with no links yet, for you to judge.

   `--seed` (default 1) fixes the split and the choice; `--unlinked` and `--test` change the 60 and the fifth.
4. **Run a baseline.** `pnpm eval run --set evals/private/holdout-dev.json --name baseline` asks about every note in the set as the app would, prints the scores, writes `evals/private/runs/<time>-baseline.json` and adds a row to `evals/log.md`.
5. **Change one thing and run again.** Give each run a `--name` that says what it tries.
   - `--model <id>`: another model, as Vercel AI Gateway names it.
   - `--reasoning none|minimal|low|medium|high|xhigh|max`: the app uses `low`.
   - `--cut <characters>`: how much of each note is sent. The app sends 300. Up to 1200.
   - `--prompt <file>`: other words for the model. `pnpm --silent eval prompt > evals/private/shorter.txt` gives you the app's to start from.
   - Also `--within <seconds>` (the app allows 18), `--first <count>` for a cheap try, `--parallel <count>`.
6. **Judge suggestions.** `pnpm eval run --set evals/private/unlinked.json --name baseline-unlinked` also writes `evals/private/to-label/<time>-baseline-unlinked.json`: each note with its id, title and body, and each suggestion with its id, title, body and rank. On every suggestion set `label` to `right`, `loose` or `wrong`, write why in `reason`, and optionally name the kind of failure in `tag`. Save it under `evals/private/labels/`.
7. **Score your labels.** `pnpm eval score --labels evals/private/labels/<file>.json` counts right, loose and wrong, overall, in the first three, and by tag.

## What the scores mean

- **Partner in the top three**: of the notes with a hidden link, how many had the hidden note among the first three picks, which is what the app shows at once. "Picked at all" counts all six.
- **Suggestions per note**: the average number of picks.
- **Got nothing, rightly**: of the notes that should get nothing, how many got none.
- **Seconds per ask**, **tokens** and **cost**: as the Gateway reports them. Cost is missing when it does not say.
- An ask with no answer (too slow, refused, not just numbers) is counted under "No answer" and left out of the scores.

A hidden link is a low bar in one way and a high one in another: the model may pick a note that does belong and that you never linked, and it counts as a miss. The labels are what tell you that.

## What is the app's, and what is not

The harness imports the app's own code: `pickNotes` (the prompt, the list as sent, the schema, the call), `candidatesFrom` and `neverPicked` (what the model is shown of each note, and what it may never pick). A flag you do not pass leaves the app's value.

Four things differ, the first three because the app does them in the database:

- **Which notes are on the list.** The app asks the database (`link_candidates`); the harness works the same list out from the export: every note but sources, the 2,000 latest changed, the first 1,500 characters of each, never the note itself, what it is linked to, what you dismissed on it, its source, or what came from it. Times are compared to the millisecond, not the microsecond.
- **A hidden link is hidden in the text too.** A vault writes a link into the note as `[[the other note's name]]`, which would give the answer away, so for that ask it is taken out of both notes. The other note's name written as plain words stays.
- **Only a full ask is measured.** The app, once it has asked about a note, later asks only about notes changed since. The harness always asks about all of them. It takes no daily ask from the workspace and keeps no picks.
- **Time.** An ask gets the whole 18 seconds; in the app, reading the notes comes out of it first.

## What it needs

Node 22.21 or later, which runs the TypeScript as it is. The commands read `.env.local` when it is there. A run needs `AI_GATEWAY_API_KEY` (see `.env.example`). Where a proxy adds the real key, any value will do. The key is never printed or written.
