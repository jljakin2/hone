import { isKind, type Kind } from "@/lib/notes/kinds";
import { bodyMax, parseTagName, sourceMax, sourcePageMax, titleMax } from "@/lib/notes/note-input";

// Reads one Markdown file from an Obsidian vault the way Obsidian reads it:
// the title is the frontmatter's `title` or the file name, tags come from the
// frontmatter and from #tags in the text, and links are [[wikilinks]] and
// Markdown links to other .md files. The body is kept as written, with line
// breaks saved as LF, as every note's body is.

export const pathMax = 1000;

export type VaultNote = {
  /** Where the file sits in the vault, e.g. "ideas/Deep work.md". */
  path: string;
  title: string;
  body: string;
  /** The frontmatter as written, without its --- lines, so an export loses nothing. */
  frontmatter: string | null;
  kind: Kind;
  /** The frontmatter's source: and page:, when each is one plain value that fits. */
  source: string | null;
  page: string | null;
  tags: string[];
  /** Each link's target as written, without its alias or heading. */
  links: string[];
};

export type ParsedFile =
  | { ok: true; note: VaultNote; droppedTags?: string[] }
  | { ok: false; reason: string };

const count = (n: number) => n.toLocaleString("en-GB");

/** Splits off YAML frontmatter fenced by --- lines at the very top. */
export function splitFrontmatter(text: string): { frontmatter: string | null; body: string } {
  const lf = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n(?:([\s\S]*?)\n)?(?:---|\.\.\.)(?:\n|$)/.exec(lf);
  if (!match) return { frontmatter: null, body: lf };
  return { frontmatter: match[1] ?? "", body: lf.slice(match[0].length) };
}

const yamlEscapes: Record<string, string> = {
  "0": "\0",
  a: "\x07",
  b: "\b",
  t: "\t",
  "\t": "\t",
  n: "\n",
  v: "\v",
  f: "\f",
  r: "\r",
  e: "\x1b",
  " ": " ",
  '"': '"',
  "/": "/",
  "\\": "\\",
  N: "\u0085",
  _: "\u00a0",
  L: "\u2028",
  P: "\u2029",
};

/** Reads a double-quoted YAML string's escapes. One it does not know stays as written. */
function doubleQuoted(inner: string): string {
  return inner.replace(/\\(x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}|[^xuU])/g, (escape, code: string) => {
    const point = code.length > 1 ? parseInt(code.slice(1), 16) : null;
    if (point !== null) return point <= 0x10ffff ? String.fromCodePoint(point) : escape;
    return yamlEscapes[code] ?? escape;
  });
}

/**
 * A plain YAML value: quotes come off, with their escapes read, and a # comment
 * after an unquoted value comes off too.
 */
function unquote(value: string): string {
  const trimmed = value.trim();
  const quoted = /^(["'])(.*)\1$/.exec(trimmed);
  if (!quoted) return trimmed.replace(/(^|\s)#.*$/, "").trim();
  return quoted[1] === '"' ? doubleQuoted(quoted[2]) : quoted[2].replaceAll("''", "'");
}

function tagWords(values: string[]): string[] {
  return values
    .flatMap((value) => unquote(value).split(/[,\s]+/))
    .map((word) => word.replace(/^(["'])(.*)\1$/, "$2").replace(/^#/, ""))
    .filter(Boolean);
}

/** One value on the key's own line: not a list, and not a block, anchor, alias or tag that YAML reads otherwise. */
function isPlainValue(value: string | string[] | undefined): value is string {
  return typeof value === "string" && !/^[|>&*!]/.test(value.trim()) && unquote(value) !== "";
}

type Frontmatter = { title?: string; kind?: string; source?: string; page?: string; tags: string[] };

/**
 * Reads the keys Hone writes: title, tags, kind, source and page. Frontmatter
 * is YAML; only plain values and lists are read here, which is how Obsidian
 * writes these keys. A list where a plain value belongs is not read. Every
 * other key stays in the frontmatter text untouched.
 */
export function readFrontmatter(yaml: string): Frontmatter {
  const keys = new Map<string, string | string[]>();
  let listKey: string | null = null;

  for (const line of yaml.split("\n")) {
    const item = /^\s*-\s*(.*)$/.exec(line);
    if (item && listKey) {
      (keys.get(listKey) as string[]).push(item[1]);
      continue;
    }
    const entry = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!entry) continue;
    const [, key, value] = entry;
    if (value === "") {
      keys.set(key, []);
      listKey = key;
    } else {
      const flow = /^\[(.*)\]$/.exec(value.replace(/\s#.*$/, "").trim());
      keys.set(key, flow ? flow[1].split(",") : value);
      listKey = null;
    }
  }

  const read: Frontmatter = { tags: [] };
  const title = keys.get("title");
  if (typeof title === "string" && unquote(title)) read.title = unquote(title);
  const source = keys.get("source");
  if (isPlainValue(source)) read.source = unquote(source);
  const page = keys.get("page");
  if (isPlainValue(page)) read.page = unquote(page);
  const kind = keys.get("kind");
  if (typeof kind === "string") read.kind = unquote(kind);
  const tags = keys.get("tags");
  if (tags !== undefined) read.tags = tagWords(Array.isArray(tags) ? tags : [tags]);
  return read;
}

/** The text with code blocks and inline code blanked out, where tags and links do not count. */
function withoutCode(body: string): string {
  let fence: string | null = null;
  const lines = body.split("\n").map((line) => {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      return "";
    }
    if (marker) {
      fence = marker;
      return "";
    }
    return line;
  });
  return lines.join("\n").replace(/`[^`\n]*`/g, "");
}

/** #tags in the text, as Obsidian finds them. A tag needs one character that is not a digit. */
export function findInlineTags(body: string): string[] {
  const tags: string[] = [];
  for (const match of withoutCode(body).matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu)) {
    const tag = match[1].replace(/\/+$/, "");
    if (/[^\d/]/.test(tag)) tags.push(tag);
  }
  return tags;
}

// Files a link can point at that are not notes. Images and other attachments
// are not brought in by this import.
const attachment = /\.(png|jpe?g|gif|bmp|svg|webp|avif|heic|tiff?|pdf|mp3|wav|m4a|ogg|flac|mp4|webm|mov|mkv|canvas|base|excalidraw)$/i;

function decode(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

/** The target of each link to another note, in the order they appear. */
export function findLinks(body: string): string[] {
  const text = withoutCode(body);
  const links: { at: number; target: string }[] = [];

  for (const match of text.matchAll(/\[\[([^[\]]+?)\]\]/g)) {
    const target = match[1].split("|")[0].split("#")[0].trim().replace(/\.md$/i, "");
    if (target && !attachment.test(target)) links.push({ at: match.index, target });
  }

  for (const match of text.matchAll(/\]\(\s*(?:<([^>]+)>|([^)\s]+))[^)]*\)/g)) {
    const href = (match[1] ?? match[2]).split(/[#?]/)[0];
    if (/^[a-z][\w+.-]*:/i.test(href)) continue;
    const target = decode(href);
    if (/\.md$/i.test(target)) links.push({ at: match.index, target });
  }

  return links.sort((a, b) => a.at - b.at).map((link) => link.target);
}

function uniqueIgnoringCase(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const characters = (text: string) => [...text].length;

/** A source or page as a note keeps it: trimmed, and null when there is none, it is too long or it holds control characters. */
export function fits(value: string | undefined, most: number): string | null {
  const text = value?.trim();
  return text && text.length <= most && !/[\u0000-\u001f\u007f]/.test(text) ? text : null;
}

// A note travels to the server as JSON in one request, which may not pass the
// 4MB next.config.ts lets a server action take. 500,000 characters of text
// fit even at four bytes each; only a note with as much frontmatter can not.
const bytesMax = 3_500_000;
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** Makes a note from one Markdown file, or says why it cannot be one. */
export function parseNoteFile(path: string, text: string): ParsedFile {
  if (path.length > pathMax) return { ok: false, reason: `Path longer than ${count(pathMax)} characters.` };

  const { frontmatter, body } = splitFrontmatter(text);
  if (characters(body) > bodyMax || characters(frontmatter ?? "") > bodyMax) {
    return { ok: false, reason: `Longer than ${count(bodyMax)} characters.` };
  }
  if (bytes({ frontmatter, body }) > bytesMax) return { ok: false, reason: "Too large to bring in." };

  const front: Frontmatter = frontmatter === null ? { tags: [] } : readFrontmatter(frontmatter);
  const fileName = path.split("/").pop()!.replace(/\.md$/i, "");
  const title = (front.title ?? fileName).trim();
  if (!title) return { ok: false, reason: "No title." };
  if (title.length > titleMax) return { ok: false, reason: `Title longer than ${count(titleMax)} characters.` };

  const kind = front.kind?.toLowerCase();
  const tags: string[] = [];
  const droppedTags: string[] = [];
  for (const raw of uniqueIgnoringCase([...front.tags, ...findInlineTags(body)])) {
    const tag = parseTagName(raw);
    if (tag) tags.push(tag);
    else droppedTags.push(raw);
  }

  const note: VaultNote = {
    path,
    title,
    body,
    frontmatter,
    kind: isKind(kind) ? kind : "idea",
    // One too long to keep stays in the frontmatter text, as every other key does.
    source: fits(front.source, sourceMax),
    page: fits(front.page, sourcePageMax),
    tags,
    links: findLinks(body),
  };
  return droppedTags.length ? { ok: true, note, droppedTags } : { ok: true, note };
}
