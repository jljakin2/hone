import { everyPage } from "@/lib/supabase/every-page";
import type { Client } from "@/lib/supabase/signed-in";

import { isKind, primitiveKinds } from "./kinds";
import { noteLabel } from "./label";
import { type ListedNote, type Tag, tagsOf } from "./queries";

/** Says of a primitive whether anything is linked to it, an essay written in Hone among them. Its own source is not counted: its page names it under the title, not among the links. */
async function readLinks(supabase: Client): Promise<(note: { id: string; source_id: string | null }) => boolean> {
  const [rows, essays] = await Promise.all([
    everyPage((from, to) => supabase.from("note_links").select("note_a, note_b").order("note_a").order("note_b").range(from, to)),
    everyPage((from, to) => supabase.from("piece_links").select("piece_id, note_id").order("piece_id").order("note_id").range(from, to)),
  ]);
  const inEssay = new Set(essays.map((row) => row.note_id));
  const linked = new Map<string, string[]>();
  for (const { note_a, note_b } of rows) {
    linked.set(note_a, [...(linked.get(note_a) ?? []), note_b]);
    linked.set(note_b, [...(linked.get(note_b) ?? []), note_a]);
  }
  return (note) => inEssay.has(note.id) || (linked.get(note.id) ?? []).some((other) => other !== note.source_id);
}

/** The primitives the writer has left unlinked. None on a database that does not have the table yet. */
export async function readLeftUnlinked(supabase: Client): Promise<Set<string>> {
  const rows = await everyPage((from, to) =>
    supabase.from("notes_left_unlinked").select("note_id").order("note_id").range(from, to),
  ).catch((error: { code?: string }) => {
    // PGRST205: there is no such table.
    if (error.code === "PGRST205") return [];
    throw error;
  });
  return new Set(rows.map((row) => row.note_id));
}

/** Every primitive with no links, the last changed first: those still to be linked, and those the writer has left unlinked. */
export async function listNotLinked(supabase: Client): Promise<{ toLink: ListedNote[]; left: ListedNote[] }> {
  const [isLinked, left, rows] = await Promise.all([
    readLinks(supabase),
    readLeftUnlinked(supabase),
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select("id, title, kind, source, source_id, created_at, updated_at, tags:note_tags(tags(id, name))")
        .eq("in_inbox", false)
        .in("kind", [...primitiveKinds])
        .order("updated_at", { ascending: false })
        .order("id")
        .range(from, to)
        .overrideTypes<
          {
            id: string;
            title: string;
            kind: string | null;
            source: string | null;
            source_id: string | null;
            created_at: string;
            updated_at: string;
            tags: { tags: Tag | null }[];
          }[],
          { merge: false }
        >(),
    ),
  ]);
  const unlinked = rows
    .filter((row) => !isLinked(row))
    .map((row) => ({
      id: row.id,
      title: noteLabel({ title: row.title, body: "" }),
      kind: isKind(row.kind) ? row.kind : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      source: row.source,
      tags: tagsOf(row.tags),
    }));
  return { toLink: unlinked.filter((note) => !left.has(note.id)), left: unlinked.filter((note) => left.has(note.id)) };
}

/** The ones still to be linked, as ids alone: what a note opened from the list steps through. */
export async function listNotLinkedIds(supabase: Client): Promise<string[]> {
  const [isLinked, left, rows] = await Promise.all([
    readLinks(supabase),
    readLeftUnlinked(supabase),
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select("id, source_id")
        .eq("in_inbox", false)
        .in("kind", [...primitiveKinds])
        .order("updated_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  return rows.filter((row) => !isLinked(row) && !left.has(row.id)).map((row) => row.id);
}

// Longer than this and the list is shown in its plain order instead.
const orderWait = 3000;

/**
 * The same notes, the ones Hone has the strongest candidates for first, then
 * those it has none for. As they came where the order cannot be had: on a
 * database that does not have `order_unlinked_notes` yet, or one too slow.
 */
export async function strongestFirst<T extends { id: string }>(supabase: Client, workspace: string, notes: T[]): Promise<T[]> {
  const { data, error } = await supabase
    .rpc("order_unlinked_notes", { p_workspace_id: workspace })
    .abortSignal(AbortSignal.timeout(orderWait));
  if (error) return notes;
  const place = new Map(data.map((id, at) => [id, at]));
  return notes.toSorted((a, b) => (place.get(a.id) ?? data.length) - (place.get(b.id) ?? data.length));
}
