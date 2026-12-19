import { isKind, type Kind } from "@/lib/notes/kinds";
import { bodyMax, parseTagName, titleMax } from "@/lib/notes/note-input";

import { pathMax, type VaultNote } from "./parse";

// A vault can hold thousands of notes, more than one server action accepts
// (4MB, set in next.config.ts). The browser sends them in batches of about
// 512KB, a note larger than that alone; the server checks each batch as if it
// came from anyone, because it can.

export type NoteRow = {
  path: string;
  title: string;
  body: string;
  kind: Kind;
  tags: string[];
  frontmatter: string | null;
};

export const notesPerBatch = 100;
export const linksPerBatch = 2000;
const bytesPerBatch = 512_000;
const tagsPerNote = 200;

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

export function noteBatches(notes: VaultNote[]): NoteRow[][] {
  const batches: NoteRow[][] = [];
  let batch: NoteRow[] = [];
  let size = 0;
  for (const { path, title, body, kind, tags, frontmatter } of notes) {
    const row = { path, title, body, kind, tags, frontmatter };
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

export function linkBatches(links: [string, string][]): [string, string][][] {
  const batches: [string, string][][] = [];
  for (let start = 0; start < links.length; start += linksPerBatch) {
    batches.push(links.slice(start, start + linksPerBatch));
  }
  return batches;
}

const characters = (text: string) => [...text].length;
const isPath = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= pathMax;

function isNoteRow(value: unknown): value is NoteRow {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    isPath(row.path) &&
    typeof row.title === "string" &&
    row.title.trim().length > 0 &&
    row.title.length <= titleMax &&
    typeof row.body === "string" &&
    characters(row.body) <= bodyMax &&
    (row.frontmatter === null || (typeof row.frontmatter === "string" && characters(row.frontmatter) <= bodyMax)) &&
    isKind(row.kind) &&
    Array.isArray(row.tags) &&
    row.tags.length <= tagsPerNote &&
    row.tags.every((tag) => parseTagName(tag) === tag)
  );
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
