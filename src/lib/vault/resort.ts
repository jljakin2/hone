import type { Kind, SourceType } from "@/lib/notes/kinds";

import { kindBeforeSorting, readNote, sourceBeforeSorting, uniqueIgnoringCase, type VaultNote } from "./parse";
import { byPath, resolver } from "./resolve";
import { countShelves, type ShelfCounts } from "./shelf-counts";
import { sortVault } from "./sort";

// Works out what the re-sort changes on notes imported before Hone knew the
// vault's folders (decision 0039). It reads them as the import would, from
// their stored path and text, and keeps what the writer has set since.

export type StoredNote = {
  id: string;
  path: string;
  title: string;
  body: string;
  frontmatter: string | null;
  kind: Kind | null;
  inInbox: boolean;
  source: string | null;
  /** Saved since it came in. */
  edited: boolean;
  /** Sorted already: read only so other notes' links find it. */
  sorted: boolean;
};

export type Resort = {
  /** The tags needed, a tag file's own spelling first. */
  tags: string[];
  /** Notes that are tag files or templates, with what the old import gave them, so anything else is the writer's own. */
  texts: {
    id: string;
    shelf: "tag" | "template";
    tag: string | null;
    was: Kind;
    source: string | null;
    page: string | null;
    tags: string[];
    /** The ids of the notes a template's links tie it to, either way. */
    links: string[];
  }[];
  /** `was` and `sourceWas` are what the note had when this was worked out. */
  notes: {
    id: string;
    was: Kind | null;
    sourceWas: string | null;
    kind: Kind | null;
    inInbox: boolean;
    sourceType: SourceType | null;
    source: string | null;
    sourceId: string | null;
    tags: string[];
  }[];
  /** Notes sorted already whose source is only now one: each note's id and its source's. */
  sources: [string, string][];
};

/** The file as the import would read it now, with what the writer has set since on top. */
function asItStands(note: StoredNote): VaultNote {
  const read = readNote(note.path, note.frontmatter, note.body).note;
  // Any other kind than the one the old import gave was picked by the writer.
  const picked = note.sorted || note.kind !== kindBeforeSorting(note.frontmatter);
  const kind = picked ? note.kind : read.kind;
  const before = sourceBeforeSorting(note.frontmatter);
  // One the old import gave that is no longer there was cleared by the writer.
  const cleared = note.source === null && before !== null && note.edited;
  const source = cleared || (note.source !== null && note.source !== before) ? note.source : read.source;
  return {
    ...read,
    title: note.title,
    kind,
    inInbox: note.inInbox || (!picked && read.inInbox),
    sourceType: kind === "source" ? read.sourceType : null,
    source,
    sourceLinks: source === read.source ? read.sourceLinks : [],
  };
}

/** `textPaths` are the tag files and templates that have left the notes already. */
export function planResort(stored: StoredNote[], textPaths: string[]): { resort: Resort; counts: ShelfCounts } {
  const inOrder = [...stored].sort((a, b) => byPath(a.path, b.path));
  const at = new Map(inOrder.map((note) => [note.path, note]));
  const { notes, texts } = sortVault([
    ...inOrder.map(asItStands),
    ...textPaths.map((path) => readNote(path, null, "").note),
  ]);
  const waiting = notes.filter((note) => !at.get(note.path)!.sorted);
  const leaving = texts.filter((text) => at.get(text.path)?.sorted === false);
  const idAt = (path: string | null) => (path === null ? null : (at.get(path)?.id ?? null));

  const resolve = resolver([...inOrder, ...textPaths.map((path) => ({ path }))]);
  const templates = new Map(leaving.flatMap((text) => (text.shelf === "template" ? [[text.path, new Set<string>()] as const] : [])));
  for (const { path, links } of templates.size ? inOrder.map((note) => readNote(note.path, note.frontmatter, note.body).note) : []) {
    for (const target of links) {
      const found = resolve(path, target);
      if (!found || !at.has(found)) continue;
      templates.get(path)?.add(idAt(found)!);
      templates.get(found)?.add(idAt(path)!);
    }
  }

  return {
    resort: {
      tags: uniqueIgnoringCase([
        ...leaving.flatMap((text) => text.tag ?? []),
        ...waiting.flatMap((note) => note.linkedTags),
      ]),
      texts: leaving.map(({ path, shelf, tag, frontmatter, body }) => {
        const { page, tags } = readNote(path, frontmatter, body).note;
        return {
          id: at.get(path)!.id,
          shelf,
          tag,
          was: kindBeforeSorting(frontmatter),
          source: sourceBeforeSorting(frontmatter),
          page,
          tags,
          links: [...(templates.get(path) ?? [])],
        };
      }),
      notes: waiting.map(({ path, kind, inInbox, sourceType, source, sourcePath, linkedTags }) => ({
        id: at.get(path)!.id,
        was: at.get(path)!.kind,
        sourceWas: at.get(path)!.source,
        kind,
        inInbox,
        sourceType,
        source,
        sourceId: idAt(sourcePath),
        tags: linkedTags,
      })),
      sources: notes.flatMap((note): [string, string][] => {
        if (!note.sourcePath) return [];
        const [from, to] = [at.get(note.path)!, at.get(note.sourcePath)!];
        return from.sorted && !to.sorted ? [[from.id, to.id]] : [];
      }),
    },
    counts: countShelves(waiting, leaving),
  };
}

/**
 * What each note in `unread` says its source is, read as the import reads it:
 * [the note, the source as written, the writer's own source it names]. `stored`
 * is every vault note, so a link finds the file it means; only the unread ones
 * need their text. What the writer has set since stays as it is.
 */
export function readSources(stored: StoredNote[], textPaths: string[], unread: ReadonlySet<string>): [string, string | null, string | null][] {
  const at = new Map(stored.map((note) => [note.path, note]));
  const { notes } = sortVault([
    ...[...stored].sort((a, b) => byPath(a.path, b.path)).map((note) => asItStands({ ...note, sorted: true })),
    ...textPaths.map((path) => readNote(path, null, "").note),
  ]);
  return notes.flatMap((note): [string, string | null, string | null][] => {
    const { id } = at.get(note.path)!;
    return unread.has(id) ? [[id, note.source, note.sourcePath ? (at.get(note.sourcePath)?.id ?? null) : null]] : [];
  });
}
