import { kindLabels, type Kind } from "@/lib/notes/kinds";
import { parseTagName, sourceMax, sourcePageMax } from "@/lib/notes/note-input";

import { insideFolder as fileInsideFolder } from "./files";
import { findInlineTags, findLinks, fits, kindBeforeSorting, readFrontmatter, readNote, splitFrontmatter } from "./parse";
import { planImport, readVault } from "./plan";
import { byPath, resolver } from "./resolve";
import { sortVault, type SortedNote } from "./sort";

// Writes a workspace's notes back out as an Obsidian vault: one Markdown file
// per note, tags in the frontmatter or as #tags in the text, links as
// [[wikilinks]]. What will not come back exactly is found by running card 6's
// import over the files in memory and comparing what it would make with the
// workspace, so the list says what an import really does.

export type ExportNote = {
  id: string;
  title: string;
  body: string;
  /** Null for a note in the inbox that has no kind yet. */
  kind: Kind | null;
  inInbox: boolean;
  source: string | null;
  /** Where in the source. */
  sourcePage: string | null;
  /** Notes made in Hone are named in the order they were made. */
  createdAt: string;
  /** False for a note imported before Hone knew the vault's folders, until the writer re-sorts. */
  sorted: boolean;
  /** Where the note came from in a vault; null for a note made in Hone. */
  sourcePath: string | null;
  frontmatter: string | null;
  tags: string[];
  /** Its images, in the order they were added. */
  images: ExportImage[];
};

/** A tag file or template from a vault: not a note, kept so that it goes back. */
export type ExportText = { id: string; path: string; title: string; body: string; frontmatter: string | null; createdAt: string };

/** An image's file name in the attachments folder, and where its bytes are read from. */
export type ExportImage = { name: string; url: string };

/** An image brought in from a vault: its path there, and where its bytes are read from, if it could be signed. */
export type ExportVaultFile = { path: string; url: string | null };

/** Where an export puts images, beside the notes. */
export const attachmentsFolder = "attachments";

export type ExportData = {
  notes: ExportNote[];
  /** Tag files and templates. */
  texts: ExportText[];
  /** Pairs of note ids. */
  links: [string, string][];
  /** Every tag in the workspace, on a note or not. */
  tags: string[];
  /** Images brought in from a vault. */
  vaultFiles: ExportVaultFile[];
};

export type ExportFile = { id: string; path: string; text: string };
export type ExportAttachment = { path: string; url: string };
/** A file that goes out without its bytes: the reason says why. */
export type Missing = { path: string; reason: string };
export type Difference = { path: string; title: string; changes: string[] };

export type Export = {
  files: ExportFile[];
  /** Captures' images, in the attachments folder. */
  attachments: ExportAttachment[];
  /** Images brought in from a vault, each at its own path. */
  vaultImages: ExportAttachment[];
  /** Vault images that cannot go out, each with why. */
  missing: Missing[];
  /** What differs for the whole workspace rather than one note. */
  notices: string[];
  differences: Difference[];
  counts: {
    notes: number;
    madeInHone: number;
    tags: number;
    tagsLeftOut: number;
    links: number;
    /** Tag files and templates. */
    texts: number;
    images: number;
    vaultFiles: number;
    differences: number;
  };
};

/** Notes read per request, so no one response carries the whole workspace. */
export const exportPageSize = 500;

const nameMax = 200;

/** A title as a file name: characters no file system or wikilink allows become "-". */
export function fileName(title: string): string {
  const name = title
    .replace(/[/\\:*?"<>|[\]#^\u0000-\u001f]/g, "-")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, nameMax)
    .replace(/[\s.]+$/, "");
  return name || "Untitled";
}

const lower = (value: string) => value.toLowerCase();
const baseName = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");
const withoutMd = (path: string) => path.replace(/\.md$/i, "");

function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** Obsidian tags have no spaces, commas or #. */
const obsidianTag = (name: string) => name.replace(/[\s,#]+/g, "-");

/** A YAML value, plain where YAML and card 6's reader take it as written, else double-quoted. */
function yamlValue(value: string): string {
  const plain =
    !/^[\s\-?:,[\]{}#&*!|>'"%@`]/.test(value) &&
    !/\s$/.test(value) &&
    !/:(\s|$)|\s#/.test(value) &&
    !/^(true|false|null|yes|no|on|off|~)$/i.test(value) &&
    !/^[-+.]?\d/.test(value) &&
    !/[\u0000-\u001f]/.test(value);
  return plain ? value : JSON.stringify(value);
}

/** Frontmatter split into top-level keys, each with the lines under it, so untouched keys stay as written. */
type Block = { key: string | null; lines: string[] };

function blocksOf(yaml: string): Block[] {
  const blocks: Block[] = [];
  for (const line of yaml.split("\n")) {
    const key = /^([A-Za-z_][\w-]*):(?:\s|$)/.exec(line)?.[1];
    if (key || !blocks.length) blocks.push({ key: key ?? null, lines: [line] });
    else blocks.at(-1)!.lines.push(line);
  }
  return blocks;
}

function setKey(blocks: Block[], key: string, lines: string[], where: "start" | "end") {
  const found = blocks.findLast((block) => block.key === key);
  if (found) found.lines = lines;
  else if (where === "start") blocks.unshift({ key, lines });
  else blocks.push({ key, lines });
}

const sameIgnoringCase = (one: string[], other: string[]) => {
  const a = new Set(one.map(lower));
  const b = new Set(other.map(lower));
  return a.size === b.size && [...a].every((value) => b.has(value));
};

/**
 * The note's frontmatter: as it was imported, with only the title, tags, kind,
 * source and page lines rewritten, and only where the file no longer says what
 * the note says. `inline` are the tags its text gives it, and `file` is what
 * the import reads in it as it stands.
 */
function frontmatterOf(note: ExportNote, path: string, tags: string[], inline: string[], file: SortedNote | undefined) {
  let blocks = note.frontmatter === null ? [] : blocksOf(note.frontmatter);
  const read = note.frontmatter === null ? { tags: [] } : readFrontmatter(note.frontmatter);
  const changed: string[] = [];

  if ((read.title ?? baseName(path)).trim() !== note.title) {
    setKey(blocks, "title", [`title: ${yamlValue(note.title)}`], "start");
    changed.push("title");
  }

  const inText = new Set(inline.map(lower));
  const needed = [...new Map(tags.map((tag) => [lower(tag), tag])).values()].filter((tag) => !inText.has(lower(tag)));
  const before = read.tags.filter((tag) => parseTagName(tag) !== null);
  if (!sameIgnoringCase([...before, ...inline], [...needed, ...inline])) {
    if (needed.length) setKey(blocks, "tags", ["tags:", ...needed.map((tag) => `  - ${yamlValue(tag)}`)], "end");
    else blocks = blocks.filter((block) => block.key !== "tags");
    changed.push("tags");
  }

  const was = note.sorted && file ? file.kind : kindBeforeSorting(note.frontmatter);
  const kind = note.kind ?? (was === null ? null : "idea");
  if (kind !== null && was !== kind) {
    setKey(blocks, "kind", [`kind: ${kind}`], "end");
    changed.push("kind");
  }

  for (const [key, value, was] of [
    ["source", note.source, note.sorted && file ? file.source : fits(read.source, sourceMax)],
    ["page", note.sourcePage, fits(read.page, sourcePageMax)],
  ] as const) {
    // One taken off in Hone stays as the vault wrote it; the difference list says it comes back.
    if (value === null || was === value) continue;
    setKey(blocks, key, [`${key}: ${yamlValue(value)}`], "end");
    changed.push(key);
  }

  const yaml = note.frontmatter === null && !blocks.length ? null : blocks.flatMap((block) => block.lines).join("\n");
  return { yaml, changed };
}

/** A path inside the folder: no absolute paths, no "..", nothing an unzip could put elsewhere. */
const insideFolder = (path: string) => /\.md$/i.test(path) && fileInsideFolder(path);

type Placed = { path: string; renamed?: "clash" | "name" | "path" | "case"; caseOf?: string };

/** Each note's path: its own from the vault, or its title, never over another note's path. */
function pathsOf(notes: ExportNote[]) {
  const paths = new Map<string, Placed>();
  const taken = new Map<string, string>();
  const kept = notes
    .filter((note) => note.sourcePath !== null && insideFolder(note.sourcePath))
    .sort((a, b) => byPath(a.sourcePath!, b.sourcePath!));
  for (const note of kept) {
    // Paths that differ only in case would be one file on most computers.
    if (taken.has(lower(note.sourcePath!))) continue;
    taken.set(lower(note.sourcePath!), note.sourcePath!);
    paths.set(note.id, { path: note.sourcePath! });
  }

  for (const note of notes) {
    if (paths.has(note.id)) continue;
    const caseOf = note.sourcePath !== null ? taken.get(lower(note.sourcePath)) : undefined;
    const base = caseOf ? withoutMd(note.sourcePath!) : fileName(note.title);
    let path = `${base}.md`;
    for (let n = 2; taken.has(lower(path)); n++) path = `${base} ${n}.md`;
    taken.set(lower(path), path);
    const unsafe = note.sourcePath !== null && !insideFolder(note.sourcePath);
    const renamed = caseOf
      ? "case"
      : unsafe
        ? "path"
        : path !== `${base}.md`
          ? "clash"
          : base !== note.title
            ? "name"
            : undefined;
    paths.set(note.id, { path, renamed, caseOf });
  }
  return paths;
}

/** A link from one file to another that card 6's import, and Obsidian, read back to the same file. */
function linkText(from: string, to: string, unique: boolean, resolve: (from: string, target: string) => string | null) {
  for (const target of unique ? [baseName(to), withoutMd(to)] : [withoutMd(to)]) {
    if (!/[[\]|#^]/.test(target) && resolve(from, target) === to) return `[[${target}]]`;
  }
  const fromFolder = from.split("/").slice(0, -1);
  const toParts = to.split("/");
  let shared = 0;
  while (shared < fromFolder.length && shared < toParts.length - 1 && fromFolder[shared] === toParts[shared]) shared++;
  const relative = [...fromFolder.slice(shared).map(() => ".."), ...toParts.slice(shared)].join("/");
  const href = encodeURI(relative).replace(/[#?()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `[${baseName(to).replace(/[[\]]/g, "")}](${href})`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What the import reads in each imported file as the notes stand, before the export adds anything to it. */
function filesAsTheyStand(notes: ExportNote[], paths: Map<string, Placed>) {
  const files = notes.map((note) => readNote(paths.get(note.id)!.path, note.frontmatter, note.body).note);
  const { notes: read, linkedTagsOf } = sortVault(files);
  return {
    asTheyStand: new Map(read.map((note) => [note.path, note])),
    // A tag file or template can be a note here, and its text tags it all the same.
    linkedTags: new Map(files.map((file) => [file.path, linkedTagsOf(file)])),
  };
}

/** Writes each note's file, and says what writing it changed. */
function writeFiles(notes: ExportNote[], paths: Map<string, Placed>, links: [string, string][]) {
  const pathOf = (id: string) => paths.get(id)!.path;
  const byFilePath = new Map(notes.map((note) => [pathOf(note.id), note]));
  const resolve = resolver([...byFilePath.keys()].map((path) => ({ path })));

  const { asTheyStand, linkedTags } = filesAsTheyStand(notes, paths);

  const nameCount = new Map<string, number>();
  for (const path of byFilePath.keys()) {
    const name = lower(baseName(path));
    nameCount.set(name, (nameCount.get(name) ?? 0) + 1);
  }

  // A link made in Hone that neither note's text makes goes under "## Links"
  // in the note whose path sorts first.
  const added = new Map<string, string[]>();
  for (const [a, b] of links) {
    const [one, other] = [pathOf(a), pathOf(b)].sort(byPath);
    const linksIn = (from: string, to: string) =>
      findLinks(byFilePath.get(from)!.body).some((target) => resolve(from, target) === to);
    if (linksIn(one, other) || linksIn(other, one)) continue;
    added.set(one, [...(added.get(one) ?? []), other]);
  }

  return [...byFilePath].map(([path, note]) => {
    const changes: string[] = [];
    const placed = paths.get(note.id)!;
    if (note.sourcePath === null) changes.push("Made in Hone.");
    if (placed.renamed === "case") {
      changes.push(`Saved as “${path}”: “${placed.caseOf}” differs from “${note.sourcePath}” only in case.`);
    }
    if (placed.renamed === "clash") changes.push(`Saved as “${path}”: another file has that name.`);
    if (placed.renamed === "name") changes.push(`Saved as “${path}”: some characters in the title cannot go in a file name.`);
    if (placed.renamed === "path") changes.push(`Saved as “${path}”: “${note.sourcePath}” is not a path inside the folder.`);

    const tags = note.tags.map(obsidianTag);
    const file = asTheyStand.get(path);
    const inline = [...findInlineTags(note.body), ...linkedTags.get(path)!.map(obsidianTag)];
    const { yaml, changed } = frontmatterOf(note, path, tags, inline, file);
    if (note.sourcePath !== null && changed.length) {
      changes.push(
        note.frontmatter === null
          ? `Frontmatter added for ${listed(changed)}.`
          : `Frontmatter: ${listed(changed)} updated.`,
      );
    }
    if (note.inInbox && !file?.inInbox) changes.push(`In the inbox: it comes back filed${note.kind === null ? " as an idea" : ""}.`);

    let body = note.body;
    const targets = (added.get(path) ?? []).sort(byPath);
    if (targets.length) {
      const lines = targets.map((to) => `- ${linkText(path, to, nameCount.get(lower(baseName(to))) === 1, resolve)}\n`);
      body += `${body === "" ? "" : body.endsWith("\n") ? "\n" : "\n\n"}## Links\n\n${lines.join("")}`;
      changes.push(`${plural(targets.length, "link", "links")} made in Hone added under “## Links”.`);
    }

    // Obsidian finds an embed by file name; each image's name is its own id.
    if (note.images.length) {
      const embeds = note.images.map((image) => `![[${image.name}]]\n`).join("");
      body += `${body === "" ? "" : body.endsWith("\n") ? "\n" : "\n\n"}${embeds}`;
      changes.push(
        `${plural(note.images.length, "image", "images")} saved in ${attachmentsFolder}/ and embedded at the end.`,
      );
    }

    let front = yaml;
    if (front === null && splitFrontmatter(body).frontmatter !== null) {
      front = "";
      changes.push("Empty frontmatter added, so the --- line the text starts with stays in the text.");
    }
    const text = front === null ? body : `---\n${front}${front === "" ? "" : "\n"}---\n${body}`;
    return { note, path, body, text, changes };
  });
}

const pairKey = (a: string, b: string) => [a, b].sort().join("\n");

export async function buildExport(data: ExportData): Promise<Export> {
  // A tag file or template is written as a note is, so its path and its title are kept the same way.
  const kept = new Set(data.texts.map((text) => text.id));
  const asNotes = data.texts.map(({ path, ...text }): ExportNote => {
    const { kind, tags } = readNote(path, text.frontmatter, text.body).note;
    return { ...text, kind, source: null, sourcePage: null, tags, inInbox: false, sorted: true, sourcePath: path, images: [] };
  });
  const everything = [...data.notes, ...asNotes].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : byPath(a.id, b.id)));
  const notes = everything.filter((note) => !kept.has(note.id));
  const paths = pathsOf(everything);
  // A link read after one of its notes was deleted has nothing to point at.
  const links = data.links.filter(([a, b]) => paths.has(a) && paths.has(b));
  const written = writeFiles(everything, paths, links);

  // Card 6's import, run over the files into an empty workspace.
  // In the folder the zip unzips to, as the writer would pick it.
  const vault = await readVault(
    written.map(({ path, text }) => ({
      path: `hone-vault/${path}`,
      size: text.length,
      text: async () => text,
      blob: async () => new Blob([text]),
    })),
  );
  const plan = planImport(vault, { paths: [], tags: [], files: [] });
  const back = new Map(vault.notes.map((note) => [note.path, note]));
  const textsBack = new Map(vault.texts.map((text) => [text.path, text]));
  const spelling = new Map(plan.newTags.map((tag) => [lower(tag), tag]));
  const resolve = resolver([...vault.notes, ...vault.texts]);
  const idAt = new Map(written.map(({ note, path }) => [path, note.id]));
  const titleAt = new Map(written.map(({ note, path }) => [path, note.title]));

  const notices: string[] = [];
  const onNotes = new Set(notes.flatMap((note) => note.tags.map(lower)));
  const withFiles = new Set(vault.texts.flatMap((text) => (text.tag ? [lower(text.tag)] : [])));
  const leftOut = data.tags.filter((tag) => !onNotes.has(lower(tag)) && !withFiles.has(lower(tag))).sort((a, b) => a.localeCompare(b));
  if (leftOut.length) notices.push(`Tags on nothing aren’t exported: ${leftOut.join(", ")}. A vault keeps tags only on its files.`);

  const recased = new Map<string, string>();
  const honeLinks = new Set(links.map(([a, b]) => pairKey(a, b)));
  const plannedLinks = new Set(plan.links.map(([a, b]) => pairKey(idAt.get(a)!, idAt.get(b)!)));
  const extra = new Map<string, string[]>();
  for (const [a, b] of plan.links) {
    if (honeLinks.has(pairKey(idAt.get(a)!, idAt.get(b)!))) continue;
    // Said on the note whose text makes the link.
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const target = back.get(from)!.links.find((link) => resolve(from, link) === to);
      if (!target) continue;
      const line = `“${target}” in its text points at ${to}, so it comes back linked to ${titleAt.get(to)}, which it is not linked to in Hone.`;
      extra.set(from, [...(extra.get(from) ?? []), line]);
    }
  }

  const differences: Difference[] = [];
  for (const { note, path, body, changes } of written) {
    const again = back.get(path);
    const text = textsBack.get(path);
    if (text) {
      // One not re-sorted yet, or kept as a note by an essay or an image, is still a note here.
      if (!kept.has(note.id)) changes.push(`It comes back as a ${text.shelf}, not a primitive.`);
      if (text.title !== note.title) changes.push(`It comes back titled “${text.title}”.`);
      if (text.body !== body) changes.push("Its text comes back changed.");
    } else if (!again) {
      const reasons = vault.skipped.filter((skipped) => skipped.path === path).map((skipped) => skipped.reason);
      changes.push(`It does not come back on import: ${reasons.join(" ")}`);
    } else {
      if (again.title !== note.title) changes.push(`It comes back titled “${again.title}”.`);
      const kind = note.kind ?? (again.inInbox ? null : "idea");
      if (again.kind !== kind && again.kind) {
        changes.push(`It comes back as ${kindLabels[again.kind].toLowerCase()}, not ${kind ? kindLabels[kind].toLowerCase() : "a capture"}.`);
      }
      if (again.inInbox && !note.inInbox) changes.push("It comes back in the inbox: its file is in the vault’s Inbox folder.");
      if (again.body !== body) changes.push("Its text comes back changed.");
      if (again.source !== note.source) changes.push(again.source === null ? "Its source does not come back." : `Its source comes back as “${again.source}”.`);
      if (again.page !== note.sourcePage) changes.push(again.page === null ? "Its page does not come back." : `Its page comes back as “${again.page}”.`);

      const tagsAgain = again.tags.map((tag) => spelling.get(lower(tag)) ?? tag);
      const matched = new Set<string>();
      for (const tag of note.tags) {
        const found =
          tagsAgain.find((again) => lower(again) === lower(tag)) ??
          tagsAgain.find((again) => lower(again) === lower(obsidianTag(tag)));
        if (!found) {
          changes.push(`Tag “${tag}” does not come back on import.`);
          continue;
        }
        matched.add(found);
        if (found === tag) continue;
        if (lower(found) === lower(tag)) recased.set(tag, found);
        else changes.push(`Tag “${tag}” comes back as “${found}”: Obsidian tags have no spaces, commas or #.`);
      }
      for (const tag of tagsAgain) {
        if (!matched.has(tag)) changes.push(`#${tag} is in its text, so it comes back tagged “${tag}”.`);
      }
    }

    for (const [a, b] of links) {
      if (plannedLinks.has(pairKey(a, b)) || (a !== note.id && b !== note.id)) continue;
      const other = a === note.id ? b : a;
      // A link to a tag file comes back as a tag, which the tag's own line says.
      if (text || textsBack.has(paths.get(other)!.path)) continue;
      changes.push(`The link to ${everything.find((n) => n.id === other)!.title} does not come back on import.`);
    }
    changes.push(...(extra.get(path) ?? []));
    if (changes.length) differences.push({ path, title: note.title, changes });
  }

  for (const [tag, found] of [...recased].sort(([a], [b]) => a.localeCompare(b))) {
    const file = plan.texts.find((planned) => planned.tag === found);
    const first = plan.notes.find((planned) => planned.tags.includes(found));
    notices.push(
      `Tag “${tag}” comes back as “${found}”: ${file ? `its file is ${file.path}` : `${titleAt.get(first!.path)} is the first file to write it that way`}.`,
    );
  }

  differences.sort((a, b) => byPath(a.path, b.path));

  // Each vault image goes back to its own path, unless something else is written there.
  const captureImages = notes.flatMap((note) =>
    note.images.map((image) => ({ path: `${attachmentsFolder}/${image.name}`, url: image.url })),
  );
  const taken = new Set([...written.map(({ path }) => path), ...captureImages.map(({ path }) => path)].map(lower));
  const missing: Missing[] = [];
  const vaultImages: ExportAttachment[] = [];
  for (const { path, url } of [...data.vaultFiles].sort((a, b) => byPath(a.path, b.path))) {
    if (!fileInsideFolder(path)) missing.push({ path, reason: "Its path is not a path inside the folder." });
    else if (taken.has(lower(path))) missing.push({ path, reason: "Another file in the export has this path." });
    else if (url === null) missing.push({ path, reason: "It could not be read from storage." });
    else {
      taken.add(lower(path));
      vaultImages.push({ path, url });
    }
  }

  return {
    files: written.map(({ note, path, text }) => ({ id: note.id, path, text })).sort((a, b) => byPath(a.path, b.path)),
    attachments: captureImages,
    vaultImages,
    missing,
    notices,
    differences,
    counts: {
      notes: notes.length,
      madeInHone: notes.filter((note) => note.sourcePath === null).length,
      tags: onNotes.size,
      tagsLeftOut: leftOut.length,
      links: links.length,
      texts: data.texts.length,
      images: notes.reduce((sum, note) => sum + note.images.length, 0),
      vaultFiles: data.vaultFiles.length,
      differences: differences.length + notices.length,
    },
  };
}

/**
 * Reads each image's bytes. A capture's image that cannot be read stops the
 * export, as before; a vault image that cannot be read is listed with why,
 * and the rest go out.
 */
export async function fetchImages(
  exported: Export,
  read: (url: string) => Promise<Response> = (url) => fetch(url),
  onRead?: (done: number) => void,
): Promise<{ bytes: Record<string, Uint8Array>; missing: Missing[] }> {
  const bytes: Record<string, Uint8Array> = {};
  const missing: Missing[] = [...exported.missing];
  let done = 0;
  for (const { path, url } of exported.attachments) {
    const response = await read(url);
    if (!response.ok) throw new Error(`Image ${path} could not be read.`);
    bytes[path] = new Uint8Array(await response.arrayBuffer());
    onRead?.(++done);
  }
  for (const { path, url } of exported.vaultImages) {
    try {
      const response = await read(url);
      if (!response.ok) throw new Error(String(response.status));
      bytes[path] = new Uint8Array(await response.arrayBuffer());
    } catch {
      missing.push({ path, reason: "It could not be read from storage." });
    }
    onRead?.(++done);
  }
  missing.sort((a, b) => byPath(a.path, b.path));
  return { bytes, missing };
}
