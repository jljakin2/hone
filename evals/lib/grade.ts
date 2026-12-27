/** How many suggestions the writer sees at once. */
export const shownAtOnce = 3;

/** One ask about one note, as a run keeps it: which notes were picked, and what the ask cost. Never a word a model wrote. */
export type AskedCase = {
  note: string;
  /** The notes that belong: one hidden partner, none for a note that should get nothing, null when nobody has said. */
  expect: string[] | null;
  /** The picked notes' ids, the closest first. Null when the ask failed. */
  picks: string[] | null;
  outcome: string;
  /** What the Gateway answered a refused ask with. */
  status?: number;
  ms: number;
  input?: number;
  cacheRead?: number;
  cacheWrite?: number;
  output?: number;
  cost?: number;
};

export type Summary = {
  cases: number;
  /** Asks that gave no answer. They count in nothing below but the seconds. */
  failed: number;
  /** Notes with a hidden partner, how many had it in the first three, and how many had it at all. */
  partners: number;
  inTopThree: number;
  found: number;
  /** Suggestions for each note that was answered, on average. */
  perNote: number | null;
  /** Notes that should get nothing, and how many got nothing. */
  shouldGetNothing: number;
  gotNothing: number;
  medianSeconds: number | null;
  worstSeconds: number | null;
  /** Null when the asks reported none. */
  inputTokens: number | null;
  cachedTokens: number | null;
  outputTokens: number | null;
  cost: number | null;
};

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const total = (values: (number | undefined)[]): number | null => {
  const said = values.filter((value) => value !== undefined);
  return said.length ? said.reduce((sum, value) => sum + value, 0) : null;
};

export function summarize(cases: AskedCase[]): Summary {
  const answered = cases.flatMap((one) => (one.picks ? [{ ...one, picks: one.picks }] : []));
  const withPartner = answered.filter((one) => one.expect?.length);
  const nothing = answered.filter((one) => one.expect?.length === 0);
  const has = (one: { expect: string[] | null; picks: string[] }, first: number) =>
    one.picks.slice(0, first).some((id) => one.expect?.includes(id));
  const seconds = cases.map((one) => one.ms / 1000);
  return {
    cases: cases.length,
    failed: cases.length - answered.length,
    partners: withPartner.length,
    inTopThree: withPartner.filter((one) => has(one, shownAtOnce)).length,
    found: withPartner.filter((one) => has(one, one.picks.length)).length,
    perNote: answered.length ? answered.reduce((sum, one) => sum + one.picks.length, 0) / answered.length : null,
    shouldGetNothing: nothing.length,
    gotNothing: nothing.filter((one) => one.picks.length === 0).length,
    medianSeconds: median(seconds),
    worstSeconds: seconds.length ? Math.max(...seconds) : null,
    inputTokens: total(cases.map((one) => one.input)),
    cachedTokens: total(cases.map((one) => one.cacheRead)),
    outputTokens: total(cases.map((one) => one.output)),
    cost: total(cases.map((one) => one.cost)),
  };
}

export const labels = ["right", "loose", "wrong"] as const;
export type Label = (typeof labels)[number];
export const isLabel = (value: unknown): value is Label => labels.some((label) => label === value);

/** One suggestion as the writer judged it. */
export type Judged = { rank: number; label: Label | null; tag?: string | null };

export type Counts = Record<Label, number>;
const none = (): Counts => ({ right: 0, loose: 0, wrong: 0 });

export type Score = {
  notes: number;
  suggestions: number;
  unjudged: number;
  all: Counts;
  /** Only the suggestions the writer would have seen first. */
  topThree: Counts;
  /** Notes where every judged suggestion was wrong. */
  notesAllWrong: number;
  /** Notes with at least one right suggestion in the first three. */
  notesWithRight: number;
  /** By failure tag, the most used first. */
  tags: [string, Counts][];
};

/** Counts the writer's labels: `cases` is each note's suggestions. */
export function score(cases: Judged[][]): Score {
  const all = none();
  const topThree = none();
  const tags = new Map<string, Counts>();
  let unjudged = 0;
  let notesAllWrong = 0;
  let notesWithRight = 0;
  for (const suggestions of cases) {
    const judged = suggestions.flatMap((one) => (one.label ? [{ ...one, label: one.label }] : []));
    unjudged += suggestions.length - judged.length;
    for (const one of judged) {
      all[one.label] += 1;
      if (one.rank <= shownAtOnce) topThree[one.label] += 1;
      const tag = one.tag?.trim();
      if (tag) tags.set(tag, { ...(tags.get(tag) ?? none()), [one.label]: (tags.get(tag)?.[one.label] ?? 0) + 1 });
    }
    if (judged.length && judged.every((one) => one.label === "wrong")) notesAllWrong += 1;
    if (judged.some((one) => one.label === "right" && one.rank <= shownAtOnce)) notesWithRight += 1;
  }
  const sum = (counts: Counts) => counts.right + counts.loose + counts.wrong;
  return {
    notes: cases.length,
    suggestions: cases.reduce((count, suggestions) => count + suggestions.length, 0),
    unjudged,
    all,
    topThree,
    notesAllWrong,
    notesWithRight,
    tags: [...tags].sort((a, b) => sum(b[1]) - sum(a[1]) || a[0].localeCompare(b[0])),
  };
}
