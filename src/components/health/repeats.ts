// Finds primitives that repeat another, by comparing their text alone. No
// model is asked: two are alike when their titles are the same but for a
// letter, or when nearly every pair of words in their bodies is.

export type Compared = { id: string; title: string; words: string };

/** A primitive that repeats another, which one, and how. */
export type Repeat = { id: string; of: string; how: string };

/** How much of two bodies has to be the same for them to be alike: about one word changed in twenty. */
const least = 0.8;
/** A body shorter than this says too little for being the same to mean anything. */
const wordsFewest = 8;

/** The words of a text, whatever its case, marks and punctuation. */
const wordsOf = (text: string): string[] => text.normalize("NFKC").toLowerCase().replace(/['’]/g, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** A title's words, but not the article it may open with. */
function titleOf(title: string): string[] {
  const words: string[] = wordsOf(title);
  return words.length > 1 && ["a", "an", "the"].includes(words[0]) ? words.slice(1) : words;
}

/** Every two words in a row, each once. None for a body too short to compare. */
const pairsOf = (words: string[]) => new Set(words.length < wordsFewest ? [] : words.slice(1).map((word, at) => `${words[at]} ${word}`));

/** Whether two sets have at least `least` of all they hold in common. Stops at the first sign that they cannot. */
function isClose(one: Set<string>, other: Set<string>): boolean {
  const [small, large] = one.size < other.size ? [one, other] : [other, one];
  let spare = small.size - (least / (1 + least)) * (small.size + large.size) + 1e-9;
  if (spare < 0) return false;
  for (const part of small) if (!large.has(part) && --spare < 0) return false;
  return true;
}

/**
 * Every pair of sets that is close. Two that are must share one of the few
 * rarest parts of each, so only sets that do are compared.
 */
function closePairs(sets: Set<string>[]): [number, number][] {
  const holders = new Map<string, number>();
  for (const set of sets) for (const part of set) holders.set(part, (holders.get(part) ?? 0) + 1);
  const byRare = new Map<string, number[]>();
  const pairs: [number, number][] = [];
  sets.forEach((set, at) => {
    const few = set.size - Math.ceil(least * set.size - 1e-9) + 1;
    const shared = [...set].filter((part) => holders.get(part)! > 1);
    // As many parts as that in no other set: nothing is close to this one.
    if (set.size - shared.length >= few) return;
    const rarest = shared.sort((a, b) => holders.get(a)! - holders.get(b)! || (a < b ? -1 : 1)).slice(0, few - (set.size - shared.length));
    const seen = new Set<number>();
    for (const part of rarest) {
      const others = byRare.get(part) ?? [];
      for (const other of others) {
        if (seen.has(other)) continue;
        seen.add(other);
        if (isClose(set, sets[other])) pairs.push([other, at]);
      }
      byRare.set(part, others);
      others.push(at);
    }
  });
  return pairs;
}

/** Whether two words are one but for a letter: "habit" and "habits", "organise" and "organize". Never short words or numbers, where a letter is the meaning. */
function isSlip(one: string, other: string): boolean {
  if (Math.min(one.length, other.length) < 4 || /\p{N}/u.test(one + other)) return false;
  let from = 0;
  while (from < one.length && one[from] === other[from]) from += 1;
  let end = 0;
  while (end < Math.min(one.length, other.length) - from && one.at(-1 - end) === other.at(-1 - end)) end += 1;
  return Math.max(one.length, other.length) - from - end <= 1;
}

// The surest first. A pair is said to be alike in the first of these that is true of it.
const ways = ["Same title and words", "Same words", "Nearly the same words", "Same title", "Nearly the same title"];

/** Each primitive that repeats another, beside the one it repeats, the surest first. */
export function findRepeats(notes: Compared[]): Repeat[] {
  const titles = notes.map((note) => titleOf(note.title));
  const bodies = notes.map((note) => wordsOf(note.words));
  const same = (texts: string[][], a: number, b: number) => texts[a].length > 0 && texts[a].join(" ") === texts[b].join(" ");

  // For each note, those it is like, and the way.
  const like = notes.map(() => new Map<number, number>());
  const note = (a: number, b: number, way: number) => {
    if ((like[a].get(b) ?? ways.length) <= way) return;
    like[a].set(b, way);
    like[b].set(a, way);
  };
  for (const [a, b] of closePairs(bodies.map(pairsOf))) note(a, b, !same(bodies, a, b) ? 2 : same(titles, a, b) ? 0 : 1);
  // Titles that are the same words but for one, whichever it is, meet under what is left. A word more, such as "not", makes another title.
  const under = new Map<string, number[]>();
  titles.forEach((words, at) => {
    words.forEach((word, gap) => {
      const rest = words.with(gap, "*").join(" ");
      const others = under.get(rest) ?? [];
      for (const other of others) {
        if (titles[other][gap] === word) note(other, at, 3);
        else if (isSlip(titles[other][gap], word)) note(other, at, 4);
      }
      under.set(rest, others);
      others.push(at);
    });
  });

  const closest = (at: number) => [...like[at]].sort((x, y) => x[1] - y[1]);
  const starts = notes
    .map((_, at) => at)
    .filter((at) => like[at].size > 0)
    .sort((a, b) => closest(a)[0][1] - closest(b)[0][1] || notes[a].title.localeCompare(notes[b].title));
  // Those alike stand together, however many they are.
  const order = new Set<number>();
  for (const start of starts) {
    if (order.has(start)) continue;
    const waiting = [start];
    for (const at of waiting) {
      if (order.has(at)) continue;
      order.add(at);
      waiting.push(...closest(at).map(([other]) => other));
    }
  }
  return [...order].map((at) => {
    const [other, way] = closest(at)[0];
    return { id: notes[at].id, of: notes[other].id, how: ways[way] };
  });
}
