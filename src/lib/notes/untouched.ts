const day = 24 * 60 * 60 * 1000;

const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** How long a note has sat since it last changed, in the largest whole unit: "3 weeks". */
export function untouchedFor(updatedAt: string, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - new Date(updatedAt).getTime()) / day));
  if (days < 1) return "less than a day";
  if (days < 14) return count(days, "day");
  if (days < 61) return count(Math.floor(days / 7), "week");
  if (days < 730) return count(Math.floor(days / 30.44), "month");
  return count(Math.floor(days / 365.25), "year");
}
