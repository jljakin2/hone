// A link to another note as a vault writes one: [[Title]], [[folder/Title]],
// [[Title#Heading]] or [[Title|the words shown]]. An embed, ![[file]], is not one.

/** Every wikilink in a line or a text: where it is, what it points at and the words it shows. */
export const wikilink = /(?<!!)\[\[([^[\]\n|]+)(?:\|([^[\]\n]*))?\]\]/g;

/**
 * What a link's target is matched by: the note's name alone, without the
 * folder before it, the heading or block after it, or its case. A vault finds
 * a note by its file's name wherever the file is, and so does Hone.
 */
export function linkKey(target: string): string {
  return target.split(/[#^]/)[0].split("/").pop()!.replace(/\.md$/i, "").trim().toLowerCase();
}

/** The keys of every note a text links to, each once. */
export function linkKeysIn(text: string): string[] {
  const keys = new Set<string>();
  for (const found of text.matchAll(wikilink)) {
    const key = linkKey(found[1]);
    if (key) keys.add(key);
  }
  return [...keys];
}

/** Which note each key names: by its title, or by the name of the file it came from, which a retitled note still answers to. */
export function resolveLinkKeys(
  keys: string[],
  notes: { id: string; title: string; sourcePath: string | null }[],
): Record<string, string | null> {
  const byName = new Map<string, string>();
  // A title wins over a file's old name, and the first of two notes with one name wins, as the list is ordered.
  for (const note of notes) {
    const file = note.sourcePath ? linkKey(note.sourcePath) : "";
    if (file && !byName.has(file)) byName.set(file, note.id);
  }
  const byTitle = new Map<string, string>();
  for (const note of notes) {
    const title = note.title.trim().toLowerCase();
    if (title && !byTitle.has(title)) byTitle.set(title, note.id);
  }
  return Object.fromEntries(keys.map((key) => [key, byTitle.get(key) ?? byName.get(key) ?? null]));
}
