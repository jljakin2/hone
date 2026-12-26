import type { MarkOf } from "@/components/shell/mark";

// What the command menu finds (decision 0051). Everything with a name is read
// once and kept in the browser, so typing asks the server for nothing: each
// key narrows what is already here.

export const foundKinds = ["primitive", "source", "essay", "capture", "tag"] as const;

export type FoundKind = (typeof foundKinds)[number];

/** One thing the writer can go to. */
export type Found = {
  /** Its kind and id, which no two things share. */
  key: string;
  kind: FoundKind;
  href: string;
  /** Empty for an essay that has no claim yet. */
  title: string;
  /** The first line of its words, where that is not its title. */
  line?: string;
  /** What it is and where it came from, said quietly: "Quote · Atomic Habits". */
  fact?: string;
  /** Drawn before its name as the lists and the graph draw it; a tag has a tag. */
  mark: MarkOf | "tag";
  /** When it was last changed; a tag has none. */
  at?: string;
};

export type Indexed = Found & { inTitle: string; inLine: string };

/** Letters and digits in lower case, each word after a space, so a word's start is found by looking for " word". */
const plain = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}`;

export const indexed = (found: Found[]): Indexed[] =>
  found.map((one) => ({ ...one, inTitle: plain(one.title), inLine: one.line ? plain(one.line) : "" }));

/** The words of a search, as they are looked for. */
export const wordsOf = (search: string) => plain(search).split(" ").filter(Boolean);

/** The words of a search as Postgres prefixes, for the search inside a note's words: a word half typed already matches. */
export const prefixQuery = (search: string) =>
  wordsOf(search)
    .map((word) => `${word}:*`)
    .join(" & ");

/**
 * How well a name answers a search, or 0 when it does not. Every word typed
 * must start a word of the name, as in the lists (decision 0045): "graph"
 * finds "Graph" and never "paragraph". A name that is the search, or starts
 * with it, comes first.
 */
export function nameScore(inTitle: string, words: string[]): number {
  let score = 0;
  for (const word of words) {
    if (!inTitle.includes(` ${word}`)) return 0;
    score += 2;
  }
  const typed = ` ${words.join(" ")}`;
  if (inTitle === typed) score += 8;
  else if (inTitle.startsWith(typed)) score += 4;
  return score;
}

/** As `nameScore`, for a thing whose first line may hold the words its title lacks. A title counts for more. */
function score(one: Indexed, words: string[]): number {
  const named = nameScore(one.inTitle, words);
  if (named) return named;
  let total = 0;
  for (const word of words) {
    if (one.inTitle.includes(` ${word}`)) total += 2;
    else if (one.inLine.includes(` ${word}`)) total += 1;
    else return 0;
  }
  return total;
}

export type FoundGroup = { kind: FoundKind; best: number; items: Indexed[] };

/** What a search finds, a group for each kind that has any, the best match first within each and the best group first. */
export function find(index: Indexed[], search: string): FoundGroup[] {
  const words = wordsOf(search);
  if (!words.length) return [];
  const groups = new Map<FoundKind, { one: Indexed; score: number }[]>();
  for (const one of index) {
    const points = score(one, words);
    if (!points) continue;
    const group = groups.get(one.kind);
    if (group) group.push({ one, score: points });
    else groups.set(one.kind, [{ one, score: points }]);
  }
  return [...groups]
    .map(([kind, hits]) => {
      // The newest first among equals; a tag has no date and keeps its order by name.
      hits.sort((a, b) => b.score - a.score || (b.one.at ?? "").localeCompare(a.one.at ?? ""));
      return { kind, best: hits[0].score, items: hits.map((hit) => hit.one) };
    })
    .sort((a, b) => b.best - a.best || foundKinds.indexOf(a.kind) - foundKinds.indexOf(b.kind));
}

/** A name cut where the words typed start its words, for the matched letters to be drawn a little stronger. */
export function matchedParts(text: string, words: string[]): { text: string; hit: boolean }[] {
  if (!words.length || !text) return [{ text, hit: false }];
  const longestFirst = [...words].sort((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const starts = new RegExp(`(?<![\\p{L}\\p{N}])(?:${longestFirst.join("|")})`, "giu");
  const parts: { text: string; hit: boolean }[] = [];
  let from = 0;
  for (const found of text.matchAll(starts)) {
    if (found.index > from) parts.push({ text: text.slice(from, found.index), hit: false });
    parts.push({ text: found[0], hit: true });
    from = found.index + found[0].length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts;
}
