const onePage = /^\d+$/;
const pageRange = /^\d+\s*[-–—]\s*\d+$/;

/** "p." before a plain page number, "pp." before a plain range, and nothing before anything else. */
export function pagePrefix(page: string): string {
  const text = page.trim();
  if (onePage.test(text)) return "p.";
  if (pageRange.test(text)) return "pp.";
  return "";
}

/**
 * Where in its source a note comes from, as the writer gave it. A plain page
 * number reads "p. 42" and a plain range "pp. 12–14"; anything else, such as
 * a chapter or a timestamp, stays exactly as written.
 */
export function pageLabel(page: string): string {
  const prefix = pagePrefix(page);
  return prefix ? `${prefix} ${page.trim()}` : page.trim();
}

/** A note's source and where in it, on one line: "Deep Work, p. 42". Empty when it has neither. */
export function sourceLine(source: string | null | undefined, page: string | null | undefined): string {
  return [source?.trim(), page?.trim() ? pageLabel(page) : ""].filter(Boolean).join(", ");
}
