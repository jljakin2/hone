import { isKind, isSourceType, type Kind, type SourceType } from "@/lib/notes/kinds";
import { bodyMax, parseTagName, sourceMax, sourcePageMax, titleMax } from "@/lib/notes/note-input";

import { pathMax } from "./parse";
import { isShape, shapeOf } from "./scaffold";
import type { SortedNote, VaultText } from "./sort";

// A vault can hold thousands of notes, more than one server action accepts
// (4MB, set in next.config.ts). The browser sends them in batches of about
// 512KB, a note larger than that alone; the server checks each batch as if it
// came from anyone, because it can.

export type NoteRow = {
  path: string;
  title: string;
  body: string;
  /** Null only in the inbox. */
  kind: Kind | null;
  inInbox?: boolean;
  sourceType?: SourceType | null;
  tags: string[];
  frontmatter: string | null;
  source?: string | null;
  page?: string | null;
  /** Which of the file's lines are the vault's own (`shapeOf`), read from the file as it comes in. */
  scaffold?: string;
};

export const notesPerBatch = 100;
export const linksPerBatch = 2000;
const bytesPerBatch = 512_000;
// A note that lists a vault's tag files has a tag for each.
const tagsPerNote = 5000;

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

/** Rows in order, in batches a request can carry. */
function batchesOf<T>(rows: T[]): T[][] {
  const batches: T[][] = [];
  let batch: T[] = [];
  let size = 0;
  for (const row of rows) {
    const rowSize = bytes(row);
    if (batch.length && (batch.length === notesPerBatch || size + rowSize > bytesPerBatch)) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(row);
    size += rowSize;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

export function noteBatches(notes: SortedNote[]): NoteRow[][] {
  return batchesOf(
    notes.map(({ path, title, body, kind, inInbox, sourceType, tags, frontmatter, source, page }) => ({
      path,
      title,
      body,
      kind,
      inInbox,
      sourceType,
      tags,
      frontmatter,
      source,
      page,
      scaffold: shapeOf(body, { title, source: source ?? null }),
    })),
  );
}

export const textBatches = (texts: VaultText[]): VaultText[][] => batchesOf(texts);

/** Links, or notes with their sources, a request's worth at a time. */
export function linkBatches<T>(links: T[]): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < links.length; start += linksPerBatch) {
    batches.push(links.slice(start, start + linksPerBatch));
  }
  return batches;
}

const characters = (text: string) => [...text].length;
/** Absent, null, or trimmed text that fits. A batch from a page loaded before notes had sources leaves both out. */
const isShortText = (value: unknown, most: number) =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= most);
const isPath = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= pathMax;

/** What a note and a kept file share: a path, a title that fits, and text that fits. */
function isFileRow(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    isPath(row.path) &&
    typeof row.title === "string" &&
    row.title.trim().length > 0 &&
    row.title.length <= titleMax &&
    typeof row.body === "string" &&
    characters(row.body) <= bodyMax &&
    (row.frontmatter === null || (typeof row.frontmatter === "string" && characters(row.frontmatter) <= bodyMax))
  );
}

const isTag = (value: unknown) => typeof value === "string" && parseTagName(value) === value;

function isNoteRow(row: unknown): row is NoteRow {
  return (
    isFileRow(row) &&
    (row.inInbox === undefined || typeof row.inInbox === "boolean") &&
    (isKind(row.kind) || (row.kind === null && row.inInbox === true)) &&
    (row.sourceType === undefined || row.sourceType === null || (row.kind === "source" && isSourceType(row.sourceType))) &&
    isShortText(row.source, sourceMax) &&
    isShortText(row.page, sourcePageMax) &&
    (row.scaffold === undefined || isShape(row.scaffold)) &&
    Array.isArray(row.tags) &&
    row.tags.length <= tagsPerNote &&
    row.tags.every(isTag)
  );
}

function isTextRow(row: unknown): row is VaultText {
  return isFileRow(row) && (row.shelf === "tag" ? isTag(row.tag) : row.shelf === "template" && row.tag === null);
}

export function parseTextRows(value: unknown): VaultText[] | null {
  if (!Array.isArray(value) || !value.length || value.length > notesPerBatch) return null;
  return value.every(isTextRow) ? value : null;
}

export function parseSourceRows(value: unknown): [string, string, string][] | null {
  if (!Array.isArray(value) || !value.length || value.length > linksPerBatch) return null;
  const rows = value.every(
    (row) =>
      Array.isArray(row) && row.length === 3 && isPath(row[0]) && isPath(row[1]) && typeof row[2] === "string" && isShortText(row[2], sourceMax),
  );
  return rows ? (value as [string, string, string][]) : null;
}

export function parseNoteRows(value: unknown): NoteRow[] | null {
  if (!Array.isArray(value) || !value.length || value.length > notesPerBatch) return null;
  return value.every(isNoteRow) ? value : null;
}

export function parseLinkPairs(value: unknown): [string, string][] | null {
  if (!Array.isArray(value) || !value.length || value.length > linksPerBatch) return null;
  const pairs = value.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(isPath));
  return pairs ? (value as [string, string][]) : null;
}
