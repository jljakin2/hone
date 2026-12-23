import type { Client } from "@/lib/supabase/signed-in";

import { familyOf, fileBucket, fileKind, fileLimits, insideFolder, isFileType, isHeic, type Family } from "./files";
import { resolver } from "./resolve";

// Images, videos, PDFs and audio a note embeds, `![[a.png|300]]` or
// `![words](a.png)`, and where each is kept. The embed's text is never
// changed: these only read it, and find the file it names among the files
// brought in from the vault.

/** An embed as written: the file it names, the width it asks for, and its words. */
export type Embed = { target: string; width: number | null; alt: string | null };

/**
 * A file an embed names, found in Hone: what it is, a short-lived address to
 * read it at, and its size. A HEIC photo the import could not draw has no
 * address: it is in Hone but cannot be shown.
 */
export type EmbedFile = { target: string; id: string; width: number | null; height: number | null; bytes: number } & (
  | { kind: Family; url: string }
  | { kind: "unshown"; url: null }
);

// File names go to the database in the address of one request, which must stay short.
export const embedsMax = 50;

const pathMax = 1000;

const imageKinds = /^(jpe?g|png|webp|gif|avif|heic|heif|tiff?|bmp|svg)$/;

/** Whether a path names an image, one Hone keeps or one it lists as not shown. */
export function isImagePath(path: string): boolean {
  const kind = fileKind(path);
  if (!kind) return false;
  if ("type" in kind) return familyOf(kind.type) === "image";
  return imageKinds.test(/\.([^./]+)$/.exec(path)![1].toLowerCase());
}

/** Whether a path names a video, PDF or audio file Hone keeps. */
function isMediaPath(path: string): boolean {
  const kind = fileKind(path);
  return kind !== null && "type" in kind && familyOf(kind.type) !== "image";
}

const embeddable = (path: string) => isImagePath(path) || isMediaPath(path);

/** Obsidian's size after a `|`: `300`, or `300x200`, of which the width is used. */
function widthOf(part: string): number | null {
  const match = /^(\d{1,5})(?:x\d{1,5})?$/.exec(part.trim());
  return match ? Number(match[1]) || null : null;
}

/** What is inside `![[` and `]]`, if it names an image. */
export function readWikiEmbed(inner: string): Embed | null {
  const [name, ...rest] = inner.split("|");
  const target = name.split("#")[0].trim();
  if (!target || !embeddable(target)) return null;
  let width: number | null = null;
  const words: string[] = [];
  for (const part of rest) {
    const size = widthOf(part);
    if (size !== null) width = size;
    else if (part.trim()) words.push(part.trim());
  }
  return { target, width, alt: words.join(" ") || null };
}

function decode(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

/** A Markdown image's words and address, if the address is an image in the vault rather than on the web. */
export function readImageLink(words: string, url: string): Embed | null {
  const bracketed = /^<(.*)>$/.exec(url);
  const href = (bracketed ? bracketed[1] : url).split(/[#?]/)[0];
  if (!href || /^[a-z][\w+.-]*:/i.test(href)) return null;
  const target = decode(href);
  if (!embeddable(target)) return null;
  const [alt, ...sizes] = words.split("|");
  const width = sizes.length ? widthOf(sizes[sizes.length - 1]) : null;
  return { target, width, alt: alt.trim() || null };
}

/** Checks what the page asks for, as if it came from anyone, because it can. */
export function parseEmbedRequest(notePath: unknown, targets: unknown): { notePath: string | null; targets: string[] } | null {
  if (notePath !== null && (typeof notePath !== "string" || notePath.length > pathMax)) return null;
  if (!Array.isArray(targets) || targets.length > embedsMax) return null;
  if (!targets.every((target) => typeof target === "string" && target.length > 0 && target.length <= pathMax)) return null;
  return { notePath, targets: [...new Set(targets as string[])] };
}

const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1).toLowerCase();

/**
 * Finds each target among the workspace's vault files, as Obsidian would
 * from the note at `notePath` (from the top of the vault for a note that did
 * not come from one), and signs an address for each found. Only rows the
 * signed-in person can read are found, so only their own files are signed.
 */
export async function signEmbeds(supabase: Client, workspace: string, notePath: string | null, targets: string[]): Promise<EmbedFile[]> {
  if (!targets.length) return [];
  const { data: rows, error } = await supabase
    .from("vault_files")
    .select("id, source_path, storage_path, content_type, byte_size, width, height, preview_path")
    .eq("workspace_id", workspace)
    .in("name_key", [...new Set(targets.map(nameOf))]);
  if (error) throw error;

  const byPath = new Map(rows.map((row) => [row.source_path, row]));
  const resolve = resolver(rows.map((row) => ({ path: row.source_path })), { notes: false });
  const from = notePath && insideFolder(notePath) ? notePath : "";
  const found = targets.flatMap((target) => {
    const path = resolve(from, target);
    return path ? [{ target, row: byPath.get(path)! }] : [];
  });
  if (!found.length) return [];

  // A HEIC photo is shown by its JPEG copy; one with none is not signed.
  const shown = (row: (typeof rows)[number]) => (isFileType(row.content_type) && isHeic(row.content_type) ? row.preview_path : row.storage_path);
  const paths = [...new Set(found.flatMap(({ row }) => shown(row) ?? []))];
  if (!paths.length) return found.map(({ target, row }) => unshown(target, row));
  const signed = await supabase.storage.from(fileBucket).createSignedUrls(paths, fileLimits.signedSeconds);
  if (signed.error) throw signed.error;
  const urls = new Map(signed.data.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])));

  // A file found but not signed is not said to be missing: the lookup fails, to be tried again.
  return found.map(({ target, row }): EmbedFile => {
    const path = shown(row);
    if (!path) return unshown(target, row);
    const url = urls.get(path);
    if (!url) throw new Error(`Storage did not sign ${path}`);
    const kind = isFileType(row.content_type) ? familyOf(row.content_type) : "image";
    return { target, id: row.id, url, kind, width: row.width, height: row.height, bytes: row.byte_size };
  });
}

const unshown = (target: string, row: { id: string; byte_size: number }): EmbedFile => ({
  target,
  id: row.id,
  url: null,
  kind: "unshown",
  width: null,
  height: null,
  bytes: row.byte_size,
});

/**
 * The files a note's text embeds, read without the editor: as it reads
 * them, except that one in code is listed too, which only costs a lookup.
 */
export function embedTargetsIn(body: string): string[] {
  const targets = new Set<string>();
  for (const match of body.matchAll(/!\[\[([^[\]\n]+?)\]\]|!\[([^\]\n]*)\]\(\s*(<[^>\n]*>|[^)\s]+)[^)\n]*\)/g)) {
    const embed = match[1] !== undefined ? readWikiEmbed(match[1]) : readImageLink(match[2], match[3]);
    if (embed) targets.add(embed.target);
  }
  return [...targets];
}

/** What a note's embeds are as the page opens it, so its images keep their room from the first paint. */
export type OpenedEmbeds = { targets: string[]; files: EmbedFile[]; signedAt: number };

/** Signs the files a note embeds, for the page to send with the note. Null if it embeds none, or the lookup failed. */
export async function embedsOnOpen(supabase: Client, workspace: string, notePath: string | null, body: string): Promise<OpenedEmbeds | null> {
  const targets = embedTargetsIn(body);
  if (!targets.length) return null;
  try {
    const batches = [];
    for (let start = 0; start < targets.length; start += embedsMax) batches.push(targets.slice(start, start + embedsMax));
    const files = await Promise.all(batches.map((batch) => signEmbeds(supabase, workspace, notePath, batch)));
    return { targets, files: files.flat(), signedAt: Date.now() };
  } catch {
    // The editor looks them up itself.
    return null;
  }
}
