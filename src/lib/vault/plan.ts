import { fileKind, limitFor, tooLarge, type PlannedFile } from "./files";
import { findTagLinks, parseNoteFile, type VaultNote } from "./parse";
import { byPath, resolver } from "./resolve";
import { sortVault, type SortedNote, type VaultText } from "./sort";

// Works out, in the browser, what a folder will bring in before anything is
// saved: which files become notes, which tags are new, which links are made,
// which links point at files that are not there, which files come in, and
// which files are left out.

export type VaultFile = { path: string; size: number; text: () => Promise<string>; blob: () => Promise<Blob> };
/** `cameIn` is a file that was brought in with something of it left off, such as a tag too long to be one. */
export type Skipped = { path: string; reason: string; cameIn?: true };
export type Vault = { notes: SortedNote[]; texts: VaultText[]; files: PlannedFile[]; skipped: Skipped[] };

/** What is in the workspace already: imported paths, of notes and of the tag files and templates kept beside them, tag names and vault file paths. */
export type AlreadyHere = {
  paths: string[];
  tags: string[];
  files: string[];
  /** Notes here with a source that is not tied to one of the workspace's own: path and source. */
  unmatched?: [string, string][];
  /**
   * Pairs of vault paths linked here. Given these, a link the folder plans between two files already
   * here is made if it is missing, so an import cut off before its links is put right by the next one.
   * Without them such a pair is left alone.
   */
  links?: [string, string][];
};

/** One link, whichever way round its two paths are given. */
export const pairKey = (pair: readonly [string, string]) => [...pair].sort(byPath).join("\n");

export type Unresolved = { path: string; title: string; target: string };

export type ImportPlan = {
  /** Notes to add, each with its path in the vault. */
  notes: SortedNote[];
  /** Tag files and templates to keep, none of them a note. */
  texts: VaultText[];
  /** Notes, tag files and templates whose path is already in the workspace. They are left exactly as they are. */
  alreadyHere: number;
  newTags: string[];
  /** Pairs of vault paths to link. Each pair touches at least one new note. */
  links: [string, string][];
  /** Each note's path, the path of the source it came from, and the source as it says it. */
  sources: [string, string, string][];
  /** Images, videos, PDFs and audio to send, each with its path in the vault. */
  files: PlannedFile[];
  /** Their bytes, all together. */
  fileBytes: number;
  /** Files whose path, in any case, is already in the workspace. They are left as they are. */
  filesAlreadyHere: number;
  unresolved: Unresolved[];
  skipped: Skipped[];
};

/** Paths relative to the picked folder: its own name is dropped when every file sits in it. */
export function stripCommonRoot(paths: string[]): string[] {
  const split = paths.map((path) => path.replace(/^\/+/, "").split("/"));
  const root = split[0]?.[0];
  const shared = split.every((parts) => parts.length > 1 && parts[0] === root);
  return split.map((parts) => (shared ? parts.slice(1) : parts).join("/"));
}

/** Reads every file in the folder. Nothing is left out without a line saying why. */
export async function readVault(files: VaultFile[]): Promise<Vault> {
  const paths = stripCommonRoot(files.map((file) => file.path));
  const parsedFiles: VaultNote[] = [];
  const kept: PlannedFile[] = [];
  const skipped: Skipped[] = [];
  const hiddenFolders = new Map<string, number>();

  await Promise.all(
    files.map(async (file, index) => {
      const path = paths[index];
      const parts = path.split("/");
      const hidden = parts.findIndex((part) => part.startsWith("."));
      // The Finder leaves a .DS_Store in every folder it opens: not the writer's, so not listed.
      if (parts.at(-1) === ".DS_Store") return;
      if (hidden === parts.length - 1) return skipped.push({ path, reason: "Hidden file." });
      if (hidden >= 0) {
        const folder = `${parts.slice(0, hidden + 1).join("/")}/`;
        return hiddenFolders.set(folder, (hiddenFolders.get(folder) ?? 0) + 1);
      }
      const kind = fileKind(path);
      if (kind && "reason" in kind) return skipped.push({ path, reason: kind.reason });
      if (kind) {
        if (file.size > limitFor(kind.type)) return skipped.push({ path, reason: tooLarge(file.size, kind.type) });
        return kept.push({ path, size: file.size, blob: file.blob });
      }
      if (!/\.md$/i.test(path)) return skipped.push({ path, reason: "Not a Markdown file." });

      let text: string;
      try {
        text = await file.text();
      } catch {
        return skipped.push({ path, reason: "Could not be read." });
      }
      const parsed = parseNoteFile(path, text);
      if (!parsed.ok) return skipped.push({ path, reason: parsed.reason });
      parsedFiles.push(parsed.note);
      for (const tag of parsed.droppedTags ?? []) {
        skipped.push({ path, reason: `Tag #${tag} is over 60 characters, so it was left off.`, cameIn: true });
      }
    }),
  );

  for (const [path, files] of hiddenFolders) {
    skipped.push({ path, reason: `Hidden folder, ${files} ${files === 1 ? "file" : "files"}.` });
  }
  parsedFiles.sort((a, b) => byPath(a.path, b.path));
  // Paths that differ only in case are one file on most computers: the first one comes in.
  kept.sort((a, b) => byPath(a.path, b.path));
  const images = kept.filter((file, index) => {
    const twin = index > 0 && kept[index - 1].path.toLowerCase() === file.path.toLowerCase();
    if (twin) skipped.push({ path: file.path, reason: "Another file’s path differs from this one only in case." });
    return !twin;
  });
  skipped.sort((a, b) => byPath(a.path, b.path) || (a.reason < b.reason ? -1 : 1));
  return { ...sortVault(parsedFiles), files: images, skipped };
}

export function planImport(vault: Vault, here: AlreadyHere): ImportPlan {
  const herePaths = new Set(here.paths);
  const notes = vault.notes.filter((note) => !herePaths.has(note.path));

  const knownTags = new Set(here.tags.map((tag) => tag.toLowerCase()));
  const newTags = new Map<string, string>();
  const texts = vault.texts.filter((text) => !herePaths.has(text.path));
  // A tag file spells its tag, whatever the notes write.
  for (const tag of [...texts.flatMap((text) => text.tag ?? []), ...notes.flatMap((note) => note.tags)]) {
    const key = tag.toLowerCase();
    if (!knownTags.has(key) && !newTags.has(key)) newTags.set(key, tag);
  }

  const resolve = resolver([...vault.notes, ...vault.texts]);
  const textPaths = new Set(vault.texts.map((text) => text.path));
  const linked = here.links && new Set(here.links.map(pairKey));
  const links = new Map<string, [string, string]>();
  const unresolved = new Map<string, Unresolved>();
  for (const note of vault.notes) {
    const shownAs = findTagLinks(note.body);
    for (const target of note.links) {
      const found = resolve(note.path, target);
      // A link to a tag is on the note as a tag, and a template is not a note.
      if (found ? textPaths.has(found) : shownAs.has(target.toLowerCase())) continue;
      if (!found) {
        const key = `${note.path}\n${target.toLowerCase()}`;
        if (!unresolved.has(key)) unresolved.set(key, { path: note.path, title: note.title, target });
        continue;
      }
      if (found === note.path) continue;
      const pair = [note.path, found].sort(byPath) as [string, string];
      const key = pairKey(pair);
      // Two notes already here: a link they have is left alone, and one they lack is made only where what is linked here is known.
      if (herePaths.has(note.path) && herePaths.has(found) && (!linked || linked.has(key))) continue;
      links.set(key, pair);
    }
  }

  // An import that stopped early left notes here untied, so those are matched too.
  const unmatched = new Map(here.unmatched);
  const sources = vault.notes.flatMap((note): [string, string, string][] =>
    note.sourcePath && note.source && (!herePaths.has(note.path) || unmatched.get(note.path) === note.source)
      ? [[note.path, note.sourcePath, note.source]]
      : [],
  );

  const hereFiles = new Set(here.files.map((path) => path.toLowerCase()));
  const files = vault.files.filter((file) => !hereFiles.has(file.path.toLowerCase()));

  return {
    notes,
    texts,
    sources,
    alreadyHere: vault.notes.length - notes.length + vault.texts.length - texts.length,
    files,
    fileBytes: files.reduce((sum, file) => sum + file.size, 0),
    filesAlreadyHere: vault.files.length - files.length,
    newTags: [...newTags.values()].sort(byPath),
    links: [...links.values()].sort((a, b) => byPath(a[0], b[0]) || byPath(a[1], b[1])),
    unresolved: [...unresolved.values()].sort((a, b) => byPath(a.path, b.path) || byPath(a.target, b.target)),
    skipped: vault.skipped,
  };
}
