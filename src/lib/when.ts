// The one way Hone writes when something happened, in every list: how long ago
// within a week ("now", "12m", "3h", "2d"), then the day ("22 Dec"), with the
// year only when it is not this one ("22 Dec 2025"). Days are told in UTC, so
// the server and the browser write the same thing.

// Three letters each, so the dates line up down a column; the browser's own short months do not all agree.
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (at: Date) => `${at.getUTCDate()} ${months[at.getUTCMonth()]}`;
const whole = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" });

const wholeDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

const minute = 60_000;
const hour = 60 * minute;
const aDay = 24 * hour;

/** When `iso` was, as a list shows it, seen from `now`. */
export function when(iso: string, now: number): string {
  const at = new Date(iso);
  const ago = now - at.getTime();
  if (Number.isNaN(ago)) return "";
  if (ago < minute) return "now";
  if (ago < hour) return `${Math.floor(ago / minute)}m`;
  if (ago < aDay) return `${Math.floor(ago / hour)}h`;
  if (ago < 7 * aDay) return `${Math.floor(ago / aDay)}d`;
  return at.getUTCFullYear() === new Date(now).getUTCFullYear() ? day(at) : `${day(at)} ${at.getUTCFullYear()}`;
}

/** The same moment in full, for a tooltip. */
export function whenInFull(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  // A day, such as a vault file's own, has no time to tell.
  return iso.length === 10 ? wholeDay.format(at) : `${whole.format(at)} UTC`;
}
