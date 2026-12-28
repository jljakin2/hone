import { isKind, type Kind, type SourceType } from "@/lib/notes/kinds";
import { bodyMax, parseTagName, sourceMax, sourcePageMax, titleMax } from "@/lib/notes/note-input";

import { shelfOf } from "./shelf";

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
  /** The frontmatter's `kind`, else its folder's, else an idea. Null in the inbox, where a note has none yet. */
  kind: Kind | null;
  inInbox: boolean;
  /** What a source is, from its folder. */
  sourceType: SourceType | null;
  /** The frontmatter's source:, else the text's Source: line, else its closing Source section. Page is the frontmatter's. Each when it is one plain value that fits. */
  source: string | null;
  /** What the text's Source: line or section links to, when `source` is that. */
  sourceLinks: string[];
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

/** The [[name|#tag]] links in the text: each target, in lower case, with the tag it is shown as. */
export function findTagLinks(body: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const [, target, alias] of withoutCode(body).matchAll(/\[\[([^[\]|#]+)(?:#[^[\]|]*)?\|\s*#([^[\]]+)\]\]/g)) {
    const tag = parseTagName(alias);
    if (tag) tags.set(target.trim().replace(/\.md$/i, "").toLowerCase(), tag);
  }
  return tags;
}

/**
 * The text's "Source:" line, above the first "# " heading: what it says with
 * its links as plain words, and what they point at. "Tags:" may sit before or
 * after it, on the same line too.
 */
export function findSourceLine(body: string): { text: string; links: string[] } | null {
  const lines = withoutCode(body).split("\n");
  const heading = lines.findIndex((line) => /^#\s/.test(line));
  const line = (heading < 0 ? lines : lines.slice(0, heading)).find((one) => /(?:^|\W)Source:/i.test(one) && /^\W*(?:Source|Tags):/i.test(one));
  if (line === undefined) return null;
  const said = /(?:^|\W)Source:\**(.*)$/i.exec(line)![1].replace(/\sTags:.*$/i, "").trim();
  const source = withoutLinks(said);
  return source.text ? source : null;
}

/** A heading that names the section under it as the source: "## Source", "# ℹ️ Sources:". Its only words are that one. */
const isSourceHeading = (line: string) => /^sources?$/i.test(line.replace(/[^A-Za-z0-9]+/g, " ").trim()) && !/[^\P{L}A-Za-zℹ]/u.test(line);

/**
 * The text's last "Source" section, when it holds at most one line: where it
 * starts and ends in the text, that line as written, without a list marker,
 * and whether the text ends with it. Headings inside code do not count.
 * `most` lets it hold more lines than one; the line given is then its first.
 */
export function sourceSectionOf(
  body: string,
  most = 1,
): { start: number; end: number; line: { from: number; to: number } | null; raw: string; closing: boolean } | null {
  let fence: string | null = null;
  let section: { start: number; headingEnd: number; end: number } | null = null;
  let at = 0;
  for (const line of body.split("\n")) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null;
    } else if (marker) {
      fence = marker;
    } else if (/^#{1,6}\s/.test(line)) {
      if (section && section.end === body.length) section.end = at;
      if (isSourceHeading(line)) section = { start: at, headingEnd: at + line.length, end: body.length };
    }
    at += line.length + 1;
  }
  // An unclosed fence would hide a heading Obsidian still reads; such a text is left alone.
  if (!section || fence) return null;

  const { start, headingEnd, end } = section;
  const lines = [...body.slice(headingEnd, end).matchAll(/[^\n]+/g)].filter((found) => found[0].trim() !== "");
  if (lines.length > most) return null;
  const closing = end === body.length;
  if (!lines.length) return { start, end, line: null, raw: "", closing };
  const found = /^(\s*(?:[-*+]\s+)?)(.*?)\s*$/.exec(lines[0][0])!;
  const from = headingEnd + lines[0].index + found[1].length;
  return { start, end, line: { from, to: from + found[2].length }, raw: found[2], closing };
}

/** The source a text names in a closing "Source" section, with its links as plain words. */
export function findSourceSection(body: string): { text: string; links: string[] } | null {
  const section = sourceSectionOf(body);
  if (!section?.raw) return null;
  const source = withoutLinks(section.raw);
  return source.text ? source : null;
}

/** A source as written, with its links as plain words, and what they point at. */
export function withoutLinks(said: string): { text: string; links: string[] } {
  const text = said
    .replace(/!?\[\[([^[\]|]+?)(?:\|([^[\]]+))?\]\]/g, (_, target: string, alias?: string) =>
      (alias ?? target.split("#")[0].split("/").pop()!.replace(/\.md$/i, "")).trim(),
    )
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();
  return { text, links: findLinks(said) };
}

export function uniqueIgnoringCase(values: string[]): string[] {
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

/** The kind the import gave a note before it knew the vault's folders: how a note not sorted yet still stands. */
export function kindBeforeSorting(frontmatter: string | null): Kind {
  const kind = frontmatter === null ? undefined : readFrontmatter(frontmatter).kind?.toLowerCase();
  // The other kinds came with the folders.
  return isKind(kind) && kind !== "source" && kind !== "atomic_essay" ? kind : "idea";
}

/** The source the import gave a note before it read the text's "Source:" line. */
export function sourceBeforeSorting(frontmatter: string | null): string | null {
  return frontmatter === null ? null : fits(readFrontmatter(frontmatter).source, sourceMax);
}

/** What a file says about itself, before its links are followed to the vault's other files. */
export function readNote(path: string, frontmatter: string | null, body: string): { note: VaultNote; droppedTags: string[] } {
  const front: Frontmatter = frontmatter === null ? { tags: [] } : readFrontmatter(frontmatter);
  const fileName = path.split("/").pop()!.replace(/\.md$/i, "");
  const shelf = shelfOf(path);

  const tags: string[] = [];
  const droppedTags: string[] = [];
  for (const raw of uniqueIgnoringCase([...front.tags, ...findInlineTags(body)])) {
    const tag = parseTagName(raw);
    if (tag) tags.push(tag);
    else droppedTags.push(raw);
  }

  const own = front.kind?.toLowerCase();
  const kind = isKind(own)
    ? own
    : shelf?.name === "inbox"
      ? null
      : shelf?.name === "source"
        ? "source"
        : shelf?.name === "note"
          ? shelf.kind
          : "idea";
  // One too long to keep stays in the frontmatter text, as every other key does.
  const said = [front.source === undefined ? null : withoutLinks(front.source), findSourceLine(body), findSourceSection(body)].find((one) =>
    fits(one?.text, sourceMax),
  );

  return {
    note: {
      path,
      title: (front.title ?? fileName).trim(),
      body,
      frontmatter,
      kind,
      inInbox: shelf?.name === "inbox",
      sourceType: kind === "source" && shelf?.name === "source" ? shelf.type : null,
      source: fits(said?.text, sourceMax),
      sourceLinks: said?.links ?? [],
      page: fits(front.page, sourcePageMax),
      tags,
      links: findLinks(body),
    },
    droppedTags,
  };
}

/** Makes a note from one Markdown file, or says why it cannot be one. */
export function parseNoteFile(path: string, text: string): ParsedFile {
  if (path.length > pathMax) return { ok: false, reason: `Path longer than ${count(pathMax)} characters.` };

  const { frontmatter, body } = splitFrontmatter(text);
  if (characters(body) > bodyMax || characters(frontmatter ?? "") > bodyMax) {
    return { ok: false, reason: `Longer than ${count(bodyMax)} characters.` };
  }
  if (bytes({ frontmatter, body }) > bytesMax) return { ok: false, reason: "Too large to bring in." };

  const { note, droppedTags } = readNote(path, frontmatter, body);
  if (!note.title) return { ok: false, reason: "No title." };
  if (note.title.length > titleMax) return { ok: false, reason: `Title longer than ${count(titleMax)} characters.` };
  return droppedTags.length ? { ok: true, note, droppedTags } : { ok: true, note };
}
