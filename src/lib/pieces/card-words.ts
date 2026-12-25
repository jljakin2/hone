// A primitive from the owner's vault opens with lines that are not its words:
// a date, a "Source:" line, a "Tags:" line and a heading that repeats its
// title. A card beside the page shows the words only. Nothing stored changes.
//
// For the merge with read-first: `src/lib/vault/scaffold.ts` there cuts the
// same lines from a note's page, and more carefully. Once both are on main,
// this file goes and the card reads `scaffold(...).visible` instead.

const dateLine = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\s*$/;
const metaLine = /^\W*(?:Source|Tags):/i;
const heading = /^#\s+(.+?)\s*$/;
const closingSource = /\n+#{1,6}\s*Sources?\s*\n+[^\n]*\s*$/i;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** The words of a primitive's text: without the lines a vault file opens and closes with, and with its links as plain words. */
export function cardWords(body: string, title: string): string {
  const lines = body.split("\n");
  let start = 0;
  for (; start < lines.length; start++) {
    const line = lines[start];
    if (line.trim() === "" || dateLine.test(line) || metaLine.test(line)) continue;
    const named = heading.exec(line)?.[1];
    if (named !== undefined && plain(named) === plain(title)) start++;
    break;
  }
  return lines
    .slice(start)
    .join("\n")
    .replace(closingSource, "")
    .replace(/\[\[([^[\]|]+?)(?:\|([^[\]]*))?\]\]/g, (_, to: string, as?: string) => as?.trim() || to.split("/").pop()!.trim())
    .trim();
}

const lineMax = 160;

/** How a primitive starts: the first line of its words, without the marks Markdown puts round them. */
export function firstLine(body: string, title: string): string {
  const line =
    cardWords(body, title)
      .split("\n")
      .find((one) => one.trim() !== "") ?? "";
  return line
    .replace(/^\s*(?:#{1,6}|[-*+>]|\d+[.)])\s+/, "")
    .replace(/[*_`]+/g, "")
    .trim()
    .slice(0, lineMax);
}
