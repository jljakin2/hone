import { pageLabel } from "@/lib/notes/source";

import type { SourcedNote } from "./queries";

// An essay's sources are the writer's own: the source and page each gathered
// note was given, grouped and put in order. Nothing here writes a citation.

export type SourceGroup = {
  /** The source as the writer first spelled it. */
  source: string;
  notes: { id: string; title: string; page: string | null }[];
};

const byText = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

/** The gathered notes under their sources, A to Z, and those with no source yet. */
export function groupBySource(notes: SourcedNote[]): { groups: SourceGroup[]; unsourced: SourcedNote[] } {
  const groups = new Map<string, SourceGroup>();
  const unsourced: SourcedNote[] = [];
  for (const note of notes) {
    const source = note.source?.trim();
    if (!source) {
      unsourced.push(note);
      continue;
    }
    const key = source.toLowerCase();
    if (!groups.has(key)) groups.set(key, { source, notes: [] });
    groups.get(key)!.notes.push({ id: note.id, title: note.title, page: note.sourcePage?.trim() || null });
  }
  for (const group of groups.values()) {
    // Pages first, in reading order; then notes with no page.
    group.notes.sort(
      (a, b) =>
        (a.page === null ? 1 : 0) - (b.page === null ? 1 : 0) ||
        byText(a.page ?? "", b.page ?? "") ||
        byText(a.title, b.title),
    );
  }
  return {
    groups: [...groups.values()].sort((a, b) => byText(a.source, b.source)),
    unsourced: unsourced.sort((a, b) => byText(a.title, b.title)),
  };
}

/** The sources as plain text: each source, then its notes with their pages. */
export function sourcesText(groups: SourceGroup[]): string {
  return groups
    .map(({ source, notes }) =>
      [source, ...notes.map((note) => `- ${note.title}${note.page ? ` (${pageLabel(note.page)})` : ""}`)].join("\n"),
    )
    .join("\n\n");
}
