import { picksMax, type ShownNote } from "@/lib/notes/link-model";

// Words that say nothing of what a note is about.
const common = new Set(
  "about after again also because been before being between both cannot could does doing down each even every from have having here into just like more most much must only other over same should some such than that their them then there these they this those through until very what when where which while with without would your".split(
    " ",
  ),
);

const wordsOf = (note: ShownNote) =>
  new Set((`${note.title} ${note.words}`.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((word) => !common.has(word)));

/**
 * Stands in for the model on a dry run, with no model and no network: picks
 * the notes that share the most uncommon words with the open one, the same
 * every time. It is here to show the harness works from end to end, and its
 * scores say nothing about the finder.
 */
export function fakePick({ open, notes, never }: { open: ShownNote; notes: ShownNote[]; never: Set<number> }): number[] {
  const each = notes.map(wordsOf);
  const inNotes = new Map<string, number>();
  for (const words of each) for (const word of words) inNotes.set(word, (inNotes.get(word) ?? 0) + 1);
  const own = wordsOf(open);
  return each
    .map((words, at) => ({
      at,
      // A word in few notes counts for more than one in many.
      shared: [...words].filter((word) => own.has(word)).reduce((sum, word) => sum + Math.log(notes.length / (inNotes.get(word) ?? 1)), 0),
    }))
    .filter((one) => !never.has(one.at) && one.shared > 3.3)
    .sort((a, b) => b.shared - a.shared || a.at - b.at)
    .slice(0, picksMax)
    .map((one) => one.at);
}
