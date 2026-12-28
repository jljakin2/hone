import { titleMax } from "./note-input";

/**
 * The first line of a note that has words on it, as the writer typed it, cut
 * at a word to fit a title. It stands in for the title of a capture that has
 * none, and is offered as the title when one is filed. Hone writes nothing.
 */
export function firstLine(body: string): string {
  const line = body
    .split("\n")
    .map((text) => text.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|>\s*)?/, "").trim())
    .find(Boolean);
  if (!line) return "";
  if (line.length <= titleMax) return line;
  const cut = line.slice(0, titleMax + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut.slice(0, titleMax)).trim();
}

/** What a note is called wherever its name is shown. */
export function noteLabel(note: { title: string; body: string }): string {
  return note.title.trim() || firstLine(note.body) || "Untitled capture";
}

// More than the lines an opening is shown on hold at any width.
const openingMax = 400;

/** How a note's words start, as plain running text: no headings, embeds or marks of Markdown. */
export function opening(words: string, max = openingMax): string {
  const plain = words
    .replace(/^```.*$/gm, "")
    .replace(/^[^\S\n]*#{1,6}[^\S\n].*$/gm, "")
    .replace(/^[^\S\n]*(?:>[^\S\n]*)*(?:[-*+][^\S\n]+(?:\[[ xX]\][^\S\n]+)?|\d+[.)][^\S\n]+)?/gm, "")
    .replace(/^[-*_][-*_\s]{2,}$/gm, "")
    .replace(/(\*\*|__|~~|==|`)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}*_])([*_])(?=\S)([^*_\n]+?)(?<=\S)\1(?![\p{L}\p{N}*_])/gu, "$2")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? plain.slice(0, max) : plain;
}

/** The same to be read, not counted: cut at a word, and saying with "…" that it goes on. */
export function excerptOf(words: string): string {
  const plain = opening(words, openingMax + 1);
  if (plain.length <= openingMax) return plain;
  const space = plain.lastIndexOf(" ");
  return `${plain.slice(0, space > 0 ? space : openingMax).trimEnd()}…`;
}
