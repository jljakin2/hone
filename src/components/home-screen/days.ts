// Home counts by day. A day is written "2024-03-09" everywhere, so two compare
// as text, and the arithmetic below is done in UTC, where every day is 24 hours.

const dayMs = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export const addDays = (day: string, days: number) => dayOf(time(day) + days * dayMs);
export const daysBetween = (from: string, to: string) => Math.round((time(to) - time(from)) / dayMs);
export const yearOf = (day: string) => Number(day.slice(0, 4));

/** The same day of the month some months away, or the first of the next month where that month has no such day. */
export function addMonths(day: string, months: number): string {
  const at = new Date(time(day));
  return dayOf(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + months, at.getUTCDate()));
}

/** The Monday on or before a day. */
export const weekStart = (day: string) => addDays(day, -weekday(day));

/** 0 for Monday to 6 for Sunday. */
export const weekday = (day: string) => (new Date(time(day)).getUTCDay() + 6) % 7;

/** Whether a day a file names is one it can have been written on: "2022-02-31" is not, nor is a year mistyped as 0203. */
export function isDay(day: string): boolean {
  const at = time(day);
  return !Number.isNaN(at) && dayOf(at) === day && yearOf(day) >= 1900;
}

/** Tells which day a moment fell on where the writer is. */
export function dayTeller(zone: string | null): (moment: string | number) => string {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: zone ?? "UTC" });
  } catch {
    format = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" });
  }
  return (moment) => {
    const parts = Object.fromEntries(format.formatToParts(new Date(moment)).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
}

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthOf = (day: string) => monthNames[Number(day.slice(5, 7)) - 1];

/** A day as Hone writes it: "9 Mar 2024". */
export const dayInWords = (day: string) => `${Number(day.slice(8))} ${monthOf(day)} ${yearOf(day)}`;

/** What was done, by what it is. */
export type Tally = { primitives: number; links: number; sources: number; essays: number };
export type Measure = keyof Tally;
/** The days something was done on, and what. */
export type Days = Record<string, Tally>;

export const measures: { id: Measure; label: string; one: string; many: string }[] = [
  { id: "primitives", label: "Primitives written", one: "primitive written", many: "primitives written" },
  { id: "links", label: "Links made", one: "link made", many: "links made" },
  { id: "sources", label: "Sources added", one: "source added", many: "sources added" },
  { id: "essays", label: "Essays finished", one: "essay finished", many: "essays finished" },
];

export const nothing: Tally = { primitives: 0, links: 0, sources: 0, essays: 0 };
export const sum = (tally: Tally) => tally.primitives + tally.links + tally.sources + tally.essays;

/** What was done from one day to another, both included. */
export function tallyOf(days: Days, from: string, to: string): Tally {
  const total = { ...nothing };
  for (const [day, tally] of Object.entries(days)) {
    if (day < from || day > to) continue;
    for (const { id } of measures) total[id] += tally[id];
  }
  return total;
}

/** "2 primitives written, 1 link made", or "" for nothing. */
export const inWords = (tally: Tally, leaveOut?: Measure) =>
  measures
    .filter(({ id }) => tally[id] > 0 && id !== leaveOut)
    .map(({ id, one, many }) => `${tally[id].toLocaleString("en-GB")} ${tally[id] === 1 ? one : many}`)
    .join(", ");

export type Period = { id: "week" | "month" | "year"; name: string; last: string; now: Tally; before: Tally };

/** This week, month and year so far, each with the whole of the one before. */
export function periodsOf(days: Days, today: string): Period[] {
  const period = (id: Period["id"], start: string, before: string): Period => ({
    id,
    name: `This ${id}`,
    last: `last ${id}`,
    now: tallyOf(days, start, today),
    before: tallyOf(days, before, addDays(start, -1)),
  });
  const week = weekStart(today);
  const month = `${today.slice(0, 7)}-01`;
  const year = `${yearOf(today)}-01-01`;
  return [period("week", week, addDays(week, -7)), period("month", month, addMonths(month, -1)), period("year", year, addMonths(year, -12))];
}

/** How far either side of today to look when nothing was written on this day. */
const near = 3;
/** The most of those to show. */
const nearMost = 3;

/**
 * What was written on this day in earlier years, the latest year first. When
 * there is nothing, the few written nearest to it, within three days.
 */
export function onThisDay<T extends { day: string }>(written: T[], today: string): { exact: boolean; found: (T & { yearsAgo: number })[] } {
  const found = written.flatMap((item) => {
    // A day in the turn of the year may be nearest to an anniversary in the year beside its own.
    const about = yearOf(today) - yearOf(item.day);
    return [about - 1, about, about + 1]
      .filter((yearsAgo) => yearsAgo > 0)
      .map((yearsAgo) => ({ ...item, yearsAgo, away: Math.abs(daysBetween(addMonths(today, -12 * yearsAgo), item.day)) }))
      .filter(({ away }) => away <= near);
  });
  const latest = (a: { day: string }, b: { day: string }) => b.day.localeCompare(a.day);
  const exact = found.filter(({ away }) => away === 0);
  if (exact.length) return { exact: true, found: exact.sort(latest) };
  return { exact: false, found: found.sort((a, b) => a.away - b.away || latest(a, b)).slice(0, nearMost).sort(latest) };
}

/** How many written on one day are shown at first. */
export const atFirst = 3;
