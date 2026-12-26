import type { MarkOf } from "@/components/shell/mark";

// What the command menu finds (decision 0051). Everything with a name is read
// once and kept in the browser, so typing asks the server for nothing: each
// key narrows what is already here.

// In the order the menu shows them, which no search changes: a group is always where it was last time.
export const foundKinds = ["primitive", "source", "essay", "tag", "capture"] as const;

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

export type FoundGroup = { kind: FoundKind; items: Indexed[] };

/** What a search finds, a group for each kind that has any, in the one order of `foundKinds`, the best match first within each. */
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
      return { kind, items: hits.map((hit) => hit.one) };
    })
    .sort((a, b) => foundKinds.indexOf(a.kind) - foundKinds.indexOf(b.kind));
}

/** A name cut where the words typed start its words, for the matched letters to be drawn a little stronger. */
export function matchedParts(text: string, words: string[]): { text: string; hit: boolean }[] {
  if (!words.length || !text) return [{ text, hit: false }];
  const longestFirst = [...words].sort((a, b) => b.length - a.length).map(escaped);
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

const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The sentence of a note that holds what was searched for, so a note found by
 * the words inside it shows why. A long sentence is cut to about `about`
 * letters around the word. The search inside the words matches by stem, so
 * "running" finds "runs": when no word is there as typed, its last letters are
 * dropped one at a time, to three. `words` are the ones found, to be drawn stronger.
 */
export function excerpt(text: string, words: string[], about = 80): { text: string; words: string[] } | undefined {
  for (let dropped = 0; dropped < 6; dropped++) {
    const tried = words.map((word) => word.slice(0, Math.max(3, word.length - dropped)));
    const hit = new RegExp(`(?<![\\p{L}\\p{N}])(?:${tried.map(escaped).join("|")})`, "iu").exec(text);
    if (!hit) continue;
    const before = text.slice(0, hit.index);
    let start = before.lastIndexOf("\n") + 1;
    for (const ended of before.matchAll(/[.!?]\s+/g)) start = Math.max(start, ended.index + ended[0].length);
    const after = /[.!?](?=\s|$)|\n/.exec(text.slice(hit.index));
    const end = after ? hit.index + after.index + (after[0] === "\n" ? 0 : 1) : text.length;
    // A heading's or a list's mark is not the writer's words.
    const lead = /^[\s#>*+-]*/.exec(text.slice(start, end))![0].length;
    let from = start + lead;
    let to = end;
    if (to - from > about) {
      from = Math.max(from, hit.index - Math.round(about / 3));
      if (from > start + lead) from += text.slice(from).search(/\s/) + 1;
      to = Math.min(end, from + about);
      if (to < end) to = from + text.slice(from, to).lastIndexOf(" ");
    }
    const cut = text.slice(from, to).replace(/\s+/g, " ").trim();
    return { text: `${from > start + lead ? "…" : ""}${cut}${to < end ? "…" : ""}`, words: tried };
  }
  return undefined;
}
