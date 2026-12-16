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
