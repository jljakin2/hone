import type { NoteRow } from "@/components/library/note-rows";
import { noteItem } from "@/components/library/screens";
import { type DatedNote, listDatedNotes, sourceTypesByTitle, tagsOf } from "@/lib/notes/queries";
import { isKind } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { noteOpening, noteTextColumns, noteWords, sourceOnCard } from "@/lib/pieces/queries";
import type { Client } from "@/lib/supabase/signed-in";

import { isDay } from "./days";

/** Something the writer wrote, to come across again: the card it has in its own list. */
export type Memory = NoteRow;

// Ids travel in the address of the request, which can only be so long.
const idsAtOnce = 100;

/** These notes with how each starts, in the order asked for. */
export async function readMemories(supabase: Client, ids: string[]): Promise<Memory[]> {
  const parts = await Promise.all(
    Array.from({ length: Math.ceil(ids.length / idsAtOnce) }, async (_, part) => {
      const { data, error } = await supabase
        .from("notes")
        .select(`id, kind, created_at, updated_at, ${noteTextColumns}, tags:note_tags(tags(id, name))`)
        .in("id", ids.slice(part * idsAtOnce, (part + 1) * idsAtOnce));
      if (error) throw error;
      return data;
    }),
  );
  const types = await sourceTypesByTitle(supabase);
  const read = new Map(
    parts.flat().map((note) => {
      const source = sourceOnCard(note);
      const memory: Memory = {
        ...noteItem({
          id: note.id,
          title: noteLabel({ title: note.title, body: noteWords(note) }),
          kind: isKind(note.kind) ? note.kind : null,
          source: note.source,
          tags: tagsOf(note.tags),
          createdAt: note.created_at,
          updatedAt: note.updated_at,
        }),
        words: noteOpening(note),
        cells: { source, sourceType: source ? types.get(source.toLowerCase()) : undefined },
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
