import { isKind, isSourceType, kindLabels, sourceTypeLabels } from "@/lib/notes/kinds";
import { everyPage } from "@/lib/supabase/every-page";
import type { Client } from "@/lib/supabase/signed-in";

import type { Graph, GraphItem, GraphLink, Place } from "./graph";

// Row-level security limits every query here to the signed-in person's workspace.

/**
 * Everything on the map: filed sources, primitives and atomic essays, those
 * written in Hone among them. A capture waits off the map until it is filed.
 */
export async function getGraph(supabase: Client): Promise<Graph> {
  const [notes, noteTags, tags, noteLinks, pieces, pieceNotes] = await Promise.all([
    everyPage((from, to) =>
      supabase.from("notes").select("id, title, kind, source_type, source_id").eq("in_inbox", false).order("id").range(from, to),
    ),
    everyPage((from, to) =>
      supabase.from("note_tags").select("note_id, tag_id").order("note_id").order("tag_id").range(from, to),
    ),
    everyPage((from, to) => supabase.from("tags").select("id, name").order("id").range(from, to)),
    everyPage((from, to) =>
      supabase.from("note_links").select("note_a, note_b").order("note_a").order("note_b").range(from, to),
    ),
    everyPage((from, to) => supabase.from("pieces").select("id, claim").order("id").range(from, to)),
    everyPage((from, to) =>
      supabase.from("piece_notes").select("piece_id, note_id").order("piece_id").order("note_id").range(from, to),
    ),
  ]);

  const tagsOf = new Map<string, string[]>();
  for (const { note_id, tag_id } of noteTags) tagsOf.set(note_id, [...(tagsOf.get(note_id) ?? []), tag_id]);

  // One line for each pair, however many ways the two are tied.
  const pairs = new Map<string, GraphLink>();
  const tie = (a: string, b: string) => {
    const pair: GraphLink = a < b ? [a, b] : [b, a];
    pairs.set(pair.join(), pair);
  };
  for (const { note_a, note_b } of noteLinks) tie(note_a, note_b);
  for (const { id, source_id } of notes) if (source_id) tie(id, source_id);
  for (const { piece_id, note_id } of pieceNotes) tie(piece_id, note_id);
  const linked = new Set([...pairs.values()].flat());

  const items: GraphItem[] = [
    ...notes.map((note): GraphItem => {
      const kind = isKind(note.kind) ? note.kind : null;
      return {
        id: note.id,
        shape: kind === "source" ? "source" : kind === "atomic_essay" ? "essay" : "primitive",
        label:
          kind === "source" && isSourceType(note.source_type)
            ? sourceTypeLabels[note.source_type].one
            : kind
              ? kindLabels[kind]
              : "Primitive",
        title: note.title.trim() || "Untitled",
        tagIds: tagsOf.get(note.id) ?? [],
        href: `/notes/${note.id}`,
        piece: false,
        linked: linked.has(note.id),
      };
    }),
    ...pieces.map((piece): GraphItem => ({
      id: piece.id,
      shape: "essay",
      label: kindLabels.atomic_essay,
      title: piece.claim.trim() || "No claim yet",
      tagIds: [],
      href: `/pieces/${piece.id}`,
      piece: true,
      linked: linked.has(piece.id),
    })),
  ];
  const onMap = new Set(items.map((item) => item.id));
  return { items, links: [...pairs.values()].filter(([a, b]) => onMap.has(a) && onMap.has(b)), tags };
}

/** Where everything with a place on the map sits. */
export async function getPlaces(supabase: Client): Promise<Place[]> {
  const rows = await everyPage((from, to) =>
    supabase.from("map_places").select("note_id, piece_id, region_tag_id, x, y").order("id").range(from, to),
  );
  return rows.flatMap(({ note_id, piece_id, region_tag_id, x, y }) => {
    const id = note_id ?? piece_id;
    return id ? [{ id, regionId: region_tag_id, x, y }] : [];
  });
}
