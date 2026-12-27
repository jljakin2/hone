export const titleMax = 300;
export const sourceMax = 2000;
/** Where in the source: a page, pages, a chapter or a timestamp. */
export const sourcePageMax = 100;
export const bodyMax = 500_000;
export const tagNameMax = 60;

export function parseTagName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > tagNameMax) return null;
  return name;
}

/** One search term or filter value from the URL. */
export function param(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

/** The value of `show` in the Notecards URL for the notes tied to nothing. */
export const looseEndsParam = "loose-ends";

/** The page of primitives with no links, and what the address of a note opened from it says. */
export const notLinked = { href: "/not-linked", label: "Not linked yet", from: "not-linked" };

/** The page of those the writer has said are to stay without links. */
export const leftUnlinked = { href: "/not-linked/left", label: "Left unlinked" };

export const fromNotLinked = (noteId: string) => `/notes/${noteId}?from=${notLinked.from}`;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

/**
 * An ilike pattern for titles holding the typed words. PostgREST reads * as %,
 * with no escape for it, so a typed * stands for any one character instead.
 */
export function titlePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`;
}
