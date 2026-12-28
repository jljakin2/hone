import { isKind, isSourceType, kindLabels, primitiveKinds, sourceTypeLabels } from "@/lib/notes/kinds";
import { readLeftUnlinked } from "@/lib/notes/not-linked";
import { everyPage } from "@/lib/supabase/every-page";
import type { Client } from "@/lib/supabase/signed-in";

import { type Graph, type GraphItem, pairOf, type Place, type PrimitiveKind } from "./graph";

// Row-level security limits every query here to the signed-in person's workspace.

/**
 * Everything on the graph: filed sources, primitives and atomic essays, those
 * written in Hone among them. A capture waits off the graph until it is filed.
 */
export async function getGraph(supabase: Client): Promise<Graph> {
  const [notes, noteTags, tags, noteLinks, pieces, pieceNotes, pieceTags, pieceLinks, left] = await Promise.all([
    everyPage((from, to) => supabase.from("notes").select("id, title, kind, source_type, source_id").eq("in_inbox", false).order("id").range(from, to)),
    everyPage((from, to) => supabase.from("note_tags").select("note_id, tag_id").order("note_id").order("tag_id").range(from, to)),
    everyPage((from, to) => supabase.from("tags").select("id, name").order("id").range(from, to)),
    everyPage((from, to) => supabase.from("note_links").select("note_a, note_b").order("note_a").order("note_b").range(from, to)),
    everyPage((from, to) => supabase.from("pieces").select("id, claim").order("id").range(from, to)),
    everyPage((from, to) => supabase.from("piece_notes").select("piece_id, note_id").order("piece_id").order("note_id").range(from, to)),
    everyPage((from, to) => supabase.from("piece_tags").select("piece_id, tag_id").order("piece_id").order("tag_id").range(from, to)),
    everyPage((from, to) => supabase.from("piece_links").select("piece_id, note_id").order("piece_id").order("note_id").range(from, to)),
    readLeftUnlinked(supabase),
  ]);

  const tagsOf = new Map<string, string[]>();
  for (const { note_id, tag_id } of noteTags) tagsOf.set(note_id, [...(tagsOf.get(note_id) ?? []), tag_id]);
  for (const { piece_id, tag_id } of pieceTags) tagsOf.set(piece_id, [...(tagsOf.get(piece_id) ?? []), tag_id]);

  const essayLinked = new Set(pieceLinks.map((link) => link.note_id));

  const items: GraphItem[] = [
    ...notes.map((note): GraphItem => {
      const kind = isKind(note.kind) ? note.kind : null;
      const shape = kind === "source" ? "source" : kind === "atomic_essay" ? "essay" : "primitive";
      return {
        id: note.id,
        shape,
        kind: shape === "primitive" && (primitiveKinds as readonly (string | null)[]).includes(kind) ? (kind as PrimitiveKind) : null,
        label: kind === "source" ? (isSourceType(note.source_type) ? sourceTypeLabels[note.source_type].one : kindLabels.source) : kind ? kindLabels[kind] : "Primitive",
        title: note.title.trim() || "Untitled",
        sourceId: note.source_id,
        tagIds: tagsOf.get(note.id) ?? [],
        href: `/notes/${note.id}`,
        piece: false,
        essayLinked: essayLinked.has(note.id),
        leftUnlinked: left.has(note.id),
      };
    }),
    ...pieces.map(
      (piece): GraphItem => ({
        id: piece.id,
        shape: "essay",
        kind: null,
        label: kindLabels.atomic_essay,
        title: piece.claim.trim() || "No claim yet",
        sourceId: null,
        tagIds: tagsOf.get(piece.id) ?? [],
        href: `/pieces/${piece.id}`,
        piece: true,
        essayLinked: false,
        leftUnlinked: false,
      }),
    ),
  ];
  return {
    items,
    links: noteLinks.map(({ note_a, note_b }) => pairOf(note_a, note_b)),
    ties: [...notes.flatMap(({ id, source_id }) => (source_id ? [pairOf(id, source_id)] : [])), ...[...pieceNotes, ...pieceLinks].map(({ piece_id, note_id }) => pairOf(piece_id, note_id))],
    tags,
  };
}

/** Where everything with a place on the graph sits. */
export async function getPlaces(supabase: Client): Promise<Place[]> {
  const rows = await everyPage((from, to) => supabase.from("map_places").select("note_id, piece_id, x, y").order("id").range(from, to));
  return rows.flatMap(({ note_id, piece_id, x, y }) => {
    const id = note_id ?? piece_id;
    return id ? [{ id, x, y }] : [];
  });
}
