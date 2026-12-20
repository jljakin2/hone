import { fileKind, limitFor, tooLarge, type PlannedFile } from "./files";
import { parseNoteFile, type VaultNote } from "./parse";

// Works out, in the browser, what a folder will bring in before anything is
// saved: which files become notes, which tags are new, which links are made,
// which links point at files that are not there, which files come in, and
// which files are left out.

export type VaultFile = { path: string; size: number; text: () => Promise<string>; blob: () => Promise<Blob> };
export type Skipped = { path: string; reason: string };
export type Vault = { notes: VaultNote[]; files: PlannedFile[]; skipped: Skipped[] };

/** What is in the workspace already: imported note paths, tag names and vault file paths. */
export type AlreadyHere = { paths: string[]; tags: string[]; files: string[] };

export type Unresolved = { path: string; title: string; target: string };

export type ImportPlan = {
  /** Notes to add, each with its path in the vault. */
  notes: VaultNote[];
  /** Files whose path is already in the workspace. They are left exactly as they are. */
  alreadyHere: number;
  newTags: string[];
  /** Pairs of vault paths to link. Each pair touches at least one new note. */
  links: [string, string][];
  /** Images, videos, PDFs and audio to send, each with its path in the vault. */
  files: PlannedFile[];
  /** Their bytes, all together. */
  fileBytes: number;
  /** Files whose path, in any case, is already in the workspace. They are left as they are. */
  filesAlreadyHere: number;
  unresolved: Unresolved[];
  skipped: Skipped[];
};

export const byPath = (a: string, b: string) => {
  const one = a.toLowerCase();
  const other = b.toLowerCase();
  if (one !== other) return one < other ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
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
  const notes: VaultNote[] = [];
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
      if (!/\.md$/i.test(path)) return skipped.push({ path, reason: "Not a Markdown note." });

      let text: string;
      try {
        text = await file.text();
      } catch {
        return skipped.push({ path, reason: "Could not be read." });
      }
      const parsed = parseNoteFile(path, text);
      if (!parsed.ok) return skipped.push({ path, reason: parsed.reason });
      notes.push(parsed.note);
      for (const tag of parsed.droppedTags ?? []) {
        skipped.push({ path, reason: `Tag #${tag} is over 60 characters, so it was left off.` });
      }
    }),
  );

  for (const [path, files] of hiddenFolders) {
    skipped.push({ path, reason: `Hidden folder, ${files} ${files === 1 ? "file" : "files"}.` });
  }
  notes.sort((a, b) => byPath(a.path, b.path));
  // Paths that differ only in case are one file on most computers: the first one comes in.
  kept.sort((a, b) => byPath(a.path, b.path));
  const images = kept.filter((file, index) => {
    const twin = index > 0 && kept[index - 1].path.toLowerCase() === file.path.toLowerCase();
    if (twin) skipped.push({ path: file.path, reason: "Another file’s path differs from this one only in case." });
    return !twin;
  });
  skipped.sort((a, b) => byPath(a.path, b.path) || (a.reason < b.reason ? -1 : 1));
  return { notes, files: images, skipped };
}

function folderOf(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

/** Joins a relative path onto a folder, reading . and .. as a file system does. */
function join(folder: string, relative: string): string | null {
  const parts = folder ? folder.split("/") : [];
  for (const part of relative.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}

/**
 * Finds the file a link points at, as Obsidian does: first beside the linking
 * note, then from the top of the vault, then any file whose path ends with the
 * link, the shortest first. Case does not matter. A link to a note may leave
 * off its `.md`; a link to any other file, such as an image, names it whole.
 */
export function resolver(files: { path: string }[], { notes = true } = {}) {
  const byLowerPath = new Map(files.map((file) => [file.path.toLowerCase(), file.path]));
  const shortestFirst = [...byLowerPath.keys()].sort((a, b) => a.length - b.length || byPath(a, b));

  return (from: string, target: string): string | null => {
    const file = !notes || /\.md$/i.test(target) ? target : `${target}.md`;
    const candidates = file.startsWith("/") ? [join("", file)] : [join(folderOf(from), file), join("", file)];
    for (const candidate of candidates) {
      const found = candidate && byLowerPath.get(candidate.toLowerCase());
      if (found) return found;
    }
    const tail = `/${file.replace(/^[./]+/, "").toLowerCase()}`;
    const match = shortestFirst.find((path) => `/${path}`.endsWith(tail));
    return match ? byLowerPath.get(match)! : null;
  };
}

export function planImport(vault: Vault, here: AlreadyHere): ImportPlan {
  const herePaths = new Set(here.paths);
  const notes = vault.notes.filter((note) => !herePaths.has(note.path));

  const knownTags = new Set(here.tags.map((tag) => tag.toLowerCase()));
  const newTags = new Map<string, string>();
  for (const tag of notes.flatMap((note) => note.tags)) {
    const key = tag.toLowerCase();
    if (!knownTags.has(key) && !newTags.has(key)) newTags.set(key, tag);
  }

  const resolve = resolver(vault.notes);
  const links = new Map<string, [string, string]>();
  const unresolved = new Map<string, Unresolved>();
  for (const note of vault.notes) {
    for (const target of note.links) {
      const found = resolve(note.path, target);
      if (!found) {
        const key = `${note.path}\n${target.toLowerCase()}`;
        if (!unresolved.has(key)) unresolved.set(key, { path: note.path, title: note.title, target });
        continue;
      }
      if (found === note.path) continue;
      // Two notes already here keep the links the writer left them.
      if (herePaths.has(note.path) && herePaths.has(found)) continue;
      const pair = [note.path, found].sort(byPath) as [string, string];
      links.set(pair.join("\n"), pair);
    }
  }

  const hereFiles = new Set(here.files.map((path) => path.toLowerCase()));
  const files = vault.files.filter((file) => !hereFiles.has(file.path.toLowerCase()));

  return {
    notes,
    alreadyHere: vault.notes.length - notes.length,
    files,
    fileBytes: files.reduce((sum, file) => sum + file.size, 0),
    filesAlreadyHere: vault.files.length - files.length,
    newTags: [...newTags.values()].sort(byPath),
    links: [...links.values()].sort((a, b) => byPath(a[0], b[0]) || byPath(a[1], b[1])),
    unresolved: [...unresolved.values()].sort((a, b) => byPath(a.path, b.path) || byPath(a.target, b.target)),
    skipped: vault.skipped,
  };
}
