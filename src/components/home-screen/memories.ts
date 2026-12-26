import { type MarkOf, markOf } from "@/components/shell/mark";
import { type DatedNote, listDatedNotes } from "@/lib/notes/queries";
import { isKind, isSourceType, noteLine } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { noteTextColumns, noteWords } from "@/lib/pieces/queries";
import type { Client } from "@/lib/supabase/signed-in";

import { isDay } from "./days";

/** Something the writer wrote, with how it starts, to come across again. */
export type Memory = { id: string; title: string; kind: string; mark: MarkOf; source: string | null; words: string };

// More than the lines shown hold at any width.
const wordsMax = 400;

// Ids travel in the address of the request, which can only be so long.
const idsAtOnce = 100;

/** How a note's words start, as plain running text: no headings, embeds or marks of Markdown. */
function opening(words: string): string {
  const plain = words
    .replace(/^```.*$/gm, "")
    .replace(/^[^\S\n]*#{1,6}[^\S\n].*$/gm, "")
    .replace(/^[^\S\n]*(?:>[^\S\n]*)*(?:[-*+][^\S\n]+(?:\[[ xX]\][^\S\n]+)?|\d+[.)][^\S\n]+)?/gm, "")
    .replace(/^[-*_][-*_\s]{2,}$/gm, "")
    .replace(/(\*\*|__|~~|==|`)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}*_])([*_])(?=\S)([^*_\n]+?)(?<=\S)\1(?![\p{L}\p{N}*_])/gu, "$2")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > wordsMax ? plain.slice(0, wordsMax) : plain;
}

/** These notes with how each starts, in the order asked for. */
export async function readMemories(supabase: Client, ids: string[]): Promise<Memory[]> {
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / idsAtOnce) }, async (_, part) => {
      const { data, error } = await supabase
        .from("notes")
        .select(`id, kind, source_type, ${noteTextColumns}`)
        .in("id", ids.slice(part * idsAtOnce, (part + 1) * idsAtOnce));
      if (error) throw error;
      return data;
    }),
  );
  const read = new Map(
    parts.flat().map((note) => {
      const kind = isKind(note.kind) ? note.kind : null;
      const words = noteWords(note);
      const memory: Memory = {
        id: note.id,
        title: noteLabel({ title: note.title, body: words }),
        kind: noteLine(kind),
        mark: markOf({ kind, sourceType: isSourceType(note.source_type) ? note.source_type : null }),
        source: note.source?.trim() || null,
        words: opening(words),
      };
      return [note.id, memory];
    }),
  );
  return ids.flatMap((id) => read.get(id) ?? []);
}

/**
 * The day a note was written: the one its file gives, or for a note made in
 * Hone the day it was made. A vault file that gives none has no day here: all
 * Hone knows is when it was imported, and that is not a day's work.
 */
export function dayWritten(note: DatedNote, dayOf: (moment: string) => string): string | null {
  if (!note.fromVault) return dayOf(note.createdAt);
  return note.writtenDay && isDay(note.writtenDay) ? note.writtenDay : null;
}

/** How many are drawn at a time. */
export const drawnAtOnce = 3;

/** A few of the writer's primitives at random, one of `not` only where there are too few others. */
export async function drawPrimitives(supabase: Client, not: string[] = [], notes?: DatedNote[]): Promise<Memory[]> {
  const all = (notes ?? (await listDatedNotes(supabase))).filter((note) => isPrimitive(note)).map((note) => note.id);
  const others = drawFrom(all.filter((id) => !not.includes(id)));
  const again = drawFrom(all.filter((id) => not.includes(id)));
  return readMemories(supabase, [...others, ...again].slice(0, drawnAtOnce));
}

function drawFrom(ids: string[]): string[] {
  const pool = [...ids];
  for (let at = 0; at < Math.min(drawnAtOnce, pool.length); at++) {
    const pick = at + Math.floor(Math.random() * (pool.length - at));
    [pool[at], pool[pick]] = [pool[pick], pool[at]];
  }
  return pool.slice(0, drawnAtOnce);
}

/** A filed note that is neither a source nor an atomic essay. */
export const isPrimitive = (note: DatedNote) => !note.inInbox && note.kind !== "source" && note.kind !== "atomic_essay";
