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

/** Words as written, with whatever is between them as one space, so a title is found whole or not at all. */
const wordsOf = (text: string) => ` ${text.normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/**
 * The one source a written source clearly names: the source whose title it
 * holds, word for word and capital for capital ("…a sample of his Waking Up
 * podcast" names Waking Up), or the one source whose title holds it. A title
 * of one word counts inside the line ("Heard on Range, around the 40 minute
 * mark" names Range) or in a short line; opening a longer sentence it is only
 * a word. Two sources named, neither inside the other, is not clear, and the
 * source stays as written.
 */
export function clearSource<Source extends { title: string }>(written: string, sources: Source[]): Source | null {
  const said = wordsOf(written);
  const count = said.trim().split(" ").length;
  const named = sources.filter((source) => {
    const title = wordsOf(source.title);
    const words = title.trim().split(" ").length;
    if (title.trim().length < 4) return false;
    // A one-word title is a name where it stands inside the line ("Heard on Range, …"), or in a short line; opening a sentence it is only a word.
    const named = words > 1 || count <= 6 || said.indexOf(title) > 0;
    return (said.includes(title) && named) || (count > 1 && said.trim().length >= 8 && title.includes(said));
  });
  const longest = named.reduce<Source | null>((best, source) => (best && best.title.length >= source.title.length ? best : source), null);
  if (!longest) return null;
  const within = wordsOf(longest.title);
  // Every other source named must be part of the longest one's title, or the other way about.
  return named.every((source) => within.includes(wordsOf(source.title)) || wordsOf(source.title).includes(within)) &&
    named.filter((source) => source.title.length === longest.title.length).length === 1
    ? longest
    : null;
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
      const sourcePath =
        linked ?? (note.source ? (byTitle.get(note.source.toLowerCase()) ?? clearSource(note.source, sources)?.path) : undefined) ?? null;
      return {
        ...note,
        linkedTags,
        tags: uniqueIgnoringCase([...note.tags, ...linkedTags]),
        sourcePath: sourcePath === note.path ? null : sourcePath,
      };
    }),
  };
}
