import { everyPage } from "@/lib/supabase/every-page";
import type { Json } from "@/lib/supabase/database.types";
import type { Client } from "@/lib/supabase/signed-in";

// How many ids go in one address.
const idsPerRead = 100;

/** Reads the rows that belong to any of these ids, however many there are of either. */
async function rowsOf<T>(ids: string[], read: (some: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let at = 0; at < ids.length; at += idsPerRead) {
    const some = ids.slice(at, at + idsPerRead);
    rows.push(...(await everyPage((from, to) => read(some, from, to))));
  }
  return rows;
}

const without = <T extends object, K extends keyof T>(row: T, key: K): Omit<T, K> => {
  const rest: Partial<T> = { ...row };
  delete rest[key];
  return rest as Omit<T, K>;
};

/**
 * What `delete_note` would hand back for these notes, read without deleting
 * them, so it can be kept before a delete is sent: `restore_note` takes either.
 * A column or table added to one belongs in the other, which the database
 * tests hold to (R14 in e2e/rls.spec.ts). Notes that are not there are left out.
 */
export async function readSnapshots(supabase: Client, ids: string[]): Promise<{ id: string; snapshot: Json }[]> {
  const some = <T>(read: (some: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) => rowsOf(ids, read);
  const either = (one: string, other: string, these: string[]) => `${one}.in.(${these.join()}),${other}.in.(${these.join()})`;
  const [notes, tags, links, sourced, images, pieces, pieceLinks, cards, paragraphs, places, dismissed, left] = await Promise.all([
    some((these, from, to) =>
      supabase
        .from("notes")
        .select(
          "id, workspace_id, title, body, source, source_page, kind, in_inbox, source_path, frontmatter, source_type, source_id, sorted_at, scaffold, created_at, updated_at",
        )
        .in("id", these)
        .order("id")
        .range(from, to),
    ),
    some((these, from, to) => supabase.from("note_tags").select("note_id, tag_id, created_at").in("note_id", these).order("note_id").order("tag_id").range(from, to)),
    some((these, from, to) =>
      supabase.from("note_links").select("note_a, note_b, created_at, imported").or(either("note_a", "note_b", these)).order("note_a").order("note_b").range(from, to),
    ),
    some((these, from, to) => supabase.from("notes").select("id, source_id").in("source_id", these).order("id").range(from, to)),
    some((these, from, to) =>
      supabase.from("note_images").select("note_id, id, storage_path, content_type, byte_size, width, height, created_at").in("note_id", these).order("id").range(from, to),
    ),
    some((these, from, to) => supabase.from("piece_notes").select("note_id, piece_id, created_at").in("note_id", these).order("note_id").order("piece_id").range(from, to)),
    some((these, from, to) => supabase.from("piece_links").select("note_id, piece_id, created_at").in("note_id", these).order("note_id").order("piece_id").range(from, to)),
    some((these, from, to) => supabase.from("board_cards").select("note_id, id, piece_id, x, y, created_at").in("note_id", these).order("id").range(from, to)),
    some((these, from, to) => supabase.from("piece_paragraphs").select("note_id, id").in("note_id", these).order("id").range(from, to)),
    some((these, from, to) => supabase.from("map_places").select("note_id, x, y, created_at").in("note_id", these).order("note_id").range(from, to)),
    some((these, from, to) =>
      supabase.from("link_dismissals").select("note_id, dismissed_id, created_at").or(either("note_id", "dismissed_id", these)).order("note_id").order("dismissed_id").range(from, to),
    ),
    some((these, from, to) => supabase.from("notes_left_unlinked").select("note_id, created_at").in("note_id", these).order("note_id").range(from, to)),
  ]);
  const arrows = await rowsOf(
    cards.map((card) => card.id),
    (these, from, to) =>
      supabase.from("board_arrows").select("id, piece_id, from_card, to_card, created_at").or(either("from_card", "to_card", these)).order("id").range(from, to),
  );

  return notes.map((note) => {
    const its = <T extends { note_id: string | null }>(rows: T[]) => rows.filter((row) => row.note_id === note.id).map((row) => without(row, "note_id"));
    const itsCards = its(cards);
    const onIts = (card: string) => itsCards.some((one) => one.id === card);
    const snapshot = {
      note,
      tags: its(tags),
      links: links.filter((link) => link.note_a === note.id || link.note_b === note.id),
      sourced: sourced.filter((one) => one.source_id === note.id).map((one) => one.id),
      images: its(images),
      pieces: its(pieces),
      piece_links: its(pieceLinks),
      cards: itsCards,
      arrows: [...new Map(arrows.map((arrow) => [arrow.id, arrow])).values()].filter((arrow) => onIts(arrow.from_card) || onIts(arrow.to_card)),
      paragraphs: its(paragraphs).map((paragraph) => paragraph.id),
      place: its(places),
      dismissed: dismissed.filter((one) => one.note_id === note.id || one.dismissed_id === note.id),
      left_unlinked: left.find((one) => one.note_id === note.id)?.created_at ?? null,
    };
    return { id: note.id, snapshot };
  });
}
