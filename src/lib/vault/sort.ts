import { parseTagName } from "@/lib/notes/note-input";

import { findTagLinks, uniqueIgnoringCase, type VaultNote } from "./parse";
import { resolver } from "./resolve";
import { shelfOf } from "./shelf";

// Follows each file's links to the vault's other files, which is what tells a
// tag from a note and a source from plain words (decision 0039). The import,
// the re-sort of notes already here and the export's check all read a vault
// through this one function, so they cannot disagree.

/** A tag file or a template: not a note, kept only so an export gives it back. */
export type VaultText = {
  path: string;
  shelf: "tag" | "template";
  title: string;
  body: string;
  frontmatter: string | null;
  /** The tag a tag file names, from its file name. */
  tag: string | null;
};

export type SortedNote = VaultNote & {
  /** The tags its links to tag files give it. `tags` holds them too. */
  linkedTags: string[];
  /** The path of the vault's source that it came from. */
  sourcePath: string | null;
};

const fileNameOf = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");

/** What a file is kept as when it is not a note. A tag file whose name is too long for a tag stays a note. */
export function textOf({ path, title, body, frontmatter }: Pick<VaultNote, "path" | "title" | "body" | "frontmatter">): VaultText | null {
  const shelf = shelfOf(path)?.name;
  if (shelf === "template") return { path, shelf, title, body, frontmatter, tag: null };
  const tag = shelf === "tag" ? parseTagName(fileNameOf(path)) : null;
  return tag ? { path, shelf: "tag", title, body, frontmatter, tag } : null;
}

export function sortVault(files: VaultNote[]): {
  notes: SortedNote[];
  texts: VaultText[];
  /** The tags a file's links to tag files give it, whether it is a note or not. */
  linkedTagsOf: (file: VaultNote) => string[];
} {
  const texts: VaultText[] = [];
  const notes: VaultNote[] = [];
  for (const file of files) {
    const text = textOf(file);
    if (text) texts.push(text);
    else notes.push(file);
  }

  const resolve = resolver(files);
  const tagAt = new Map(texts.flatMap((text) => (text.tag ? [[text.path, text.tag] as const] : [])));
  const sources = notes.filter((note) => note.kind === "source");
  const sourcePaths = new Set(sources.map((note) => note.path));
  const byTitle = new Map(sources.map((note) => [note.title.toLowerCase(), note.path]));

  const linkedTagsOf = (file: VaultNote) => {
    const shownAs = findTagLinks(file.body);
    return uniqueIgnoringCase(
      file.links.flatMap((target) => {
        const found = resolve(file.path, target);
        // A [[name|#tag]] with no file behind it is still a tag.
        return (found ? tagAt.get(found) : shownAs.get(target.toLowerCase())) ?? [];
      }),
    );
  };

  return {
    texts,
    linkedTagsOf,
    notes: notes.map((note) => {
      const linkedTags = linkedTagsOf(note);
      const linked = note.sourceLinks
        .map((target) => resolve(note.path, target))
        .find((path) => path !== null && sourcePaths.has(path));
      const sourcePath = linked ?? (note.source ? byTitle.get(note.source.toLowerCase()) : undefined) ?? null;
      return {
        ...note,
        linkedTags,
        tags: uniqueIgnoringCase([...note.tags, ...linkedTags]),
        sourcePath: sourcePath === note.path ? null : sourcePath,
      };
    }),
  };
}
