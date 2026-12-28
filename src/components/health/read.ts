import { headers } from "next/headers";
import { cache } from "react";

import { addDays, dayTeller } from "@/components/home-screen/days";
import { dayWritten } from "@/components/home-screen/memories";
import { primitiveKinds } from "@/lib/notes/kinds";
import { readLeftUnlinked } from "@/lib/notes/not-linked";
import { mixed, type MixedNote, type Tag } from "@/lib/notes/queries";
import { listPieces, noteTextColumns, noteWords } from "@/lib/pieces/queries";
import { everyPage } from "@/lib/supabase/every-page";
import { createClient } from "@/lib/supabase/server";
import { listCountedTags } from "@/lib/tags/queries";
import { visitTime } from "@/lib/visit";

import { changeDays } from "./lists";
import { findRepeats } from "./repeats";

// What the Health page is worked out from. Row-level security limits every
// query here to the signed-in person's workspace, and nothing is written.

export type HealthNote = MixedNote & { source: string | null; sourceId: string | null; fromVault: boolean; writtenDay: string | null };

/** `essay`: `a` is an essay written in Hone, which is not among the notes. */
type Link = { a: string; b: string; createdAt: string; imported: boolean; essay?: true };

/** A filed primitive, as the Primitives page counts them. */
const isPrimitive = (note: HealthNote | undefined) => note !== undefined && !note.inInbox && primitiveKinds.some((kind) => kind === note.kind);

// The numbers and the lists read the same notes and links once a request.
const readGraph = cache(async () => {
  const supabase = await createClient();
  const [rows, linkRows, essayRows] = await Promise.all([
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select("id, title, kind, source, source_id, source_type, source_path, written_day, in_inbox, created_at, updated_at, tags:note_tags(tags(id, name))")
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
            source_type: string | null;
            source_path: string | null;
            written_day: string | null;
            in_inbox: boolean;
            created_at: string;
            updated_at: string;
            tags: { tags: Tag | null }[];
          }[],
          { merge: false }
        >(),
    ),
    everyPage((from, to) =>
      supabase.from("note_links").select("note_a, note_b, created_at, imported").order("note_a").order("note_b").range(from, to),
    ),
    everyPage((from, to) =>
      supabase.from("piece_links").select("piece_id, note_id, created_at").order("piece_id").order("note_id").range(from, to),
    ),
  ]);
  const listed = await mixed(supabase, rows);
  const notes = new Map(
    rows.map((row, at): [string, HealthNote] => [
      row.id,
      {
        ...listed[at],
        source: row.source?.trim() || null,
        sourceId: row.source_id,
        fromVault: row.source_path !== null,
        writtenDay: row.written_day,
      },
    ]),
  );
  // A primitive's tie to its own source is not a link: its page names the source under the title.
  const links = [
    ...linkRows
      .map((row): Link => ({ a: row.note_a, b: row.note_b, createdAt: row.created_at, imported: row.imported }))
      .filter(({ a, b }) => notes.get(a)?.sourceId !== b && notes.get(b)?.sourceId !== a),
    ...essayRows.map((row): Link => ({ a: row.piece_id, b: row.note_id, createdAt: row.created_at, imported: false, essay: true })),
  ];
  return { notes, links, primitives: [...notes.values()].filter(isPrimitive) };
});

/** What each thing is linked to. */
function tiesOf(links: Link[]): Map<string, string[]> {
  const ties = new Map<string, string[]>();
  for (const { a, b } of links) {
    ties.set(a, [...(ties.get(a) ?? []), b]);
    ties.set(b, [...(ties.get(b) ?? []), a]);
  }
  return ties;
}

export type Numbers = { primitives: number; links: number; perPrimitive: number; unlinked: number };

function count(primitives: HealthNote[], links: Link[]): Numbers {
  const counted = new Set(primitives.map((note) => note.id));
  // A link between two sources or two essays is not a primitive's.
  const theirs = links.filter(({ a, b }) => counted.has(a) || counted.has(b));
  const ties = tiesOf(theirs);
  const all = primitives.length;
  return {
    primitives: all,
    links: theirs.length,
    perPrimitive: all ? theirs.length / all : 0,
    unlinked: all ? primitives.filter((note) => !ties.has(note.id)).length / all : 0,
  };
}

/**
 * The numbers now, and as they stood 30 days ago, told by the day each thing
 * was written as Home tells it. A vault file with no day, and so a link the
 * import made to one, counts as there already. What has been deleted since
 * leaves no trace, so only what is still here is counted then.
 */
export async function readNumbers(): Promise<{ now: Numbers; before: Numbers }> {
  const [{ notes, links, primitives }, sent, now] = await Promise.all([readGraph(), headers(), visitTime()]);
  const dayOf = dayTeller(sent.get("x-vercel-ip-timezone"));
  const since = addDays(dayOf(now), -changeDays);
  const old = new Set([...notes.values()].filter((note) => (dayWritten(note, dayOf) ?? "") <= since).map((note) => note.id));
  return {
    now: count(primitives, links),
    before: count(
      primitives.filter((note) => old.has(note.id)),
      // A link is no older than the two it ties.
      links.filter(({ a, b, imported, createdAt, essay }) => (essay || old.has(a)) && old.has(b) && (imported || dayOf(createdAt) <= since)),
    ),
  };
}

/** Everything that needs attention but the repeats, which need every primitive's words. */
export const readLists = cache(async () => {
  const supabase = await createClient();
  const [{ notes, links, primitives }, left, tags, pieces, gathered] = await Promise.all([
    readGraph(),
    readLeftUnlinked(supabase),
    listCountedTags(supabase),
    listPieces(supabase),
    everyPage((from, to) =>
      supabase.from("piece_notes").select("piece_id, note_id").order("piece_id").order("note_id").range(from, to),
    ),
  ]);
  const ties = tiesOf(links);
  const tiedTo = (note: HealthNote) => ties.get(note.id) ?? [];
  const onePiece = new Set([
    ...gathered.flatMap(({ piece_id, note_id }) => (isPrimitive(notes.get(note_id)) ? [piece_id] : [])),
    ...links.flatMap(({ a, b, essay }) => (essay && isPrimitive(notes.get(b)) ? [a] : [])),
  ]);
  const claims = new Map(pieces.map(({ id, claim }) => [id, claim.trim() || "No claim yet"]));

  const fromSource = new Map<string, HealthNote[]>();
  for (const note of primitives) {
    if (note.sourceId) fromSource.set(note.sourceId, [...(fromSource.get(note.sourceId) ?? []), note]);
  }
  const once = tags.filter((tag) => tag.items === 1);
  const isOnce = new Set(once.map((tag) => tag.id));

  return {
    tags,
    pieces,
    noLinks: primitives.filter((note) => !ties.has(note.id) && !left.has(note.id)),
    oneLink: primitives.flatMap((note) => {
      const [to, ...others] = tiedTo(note);
      return to && !others.length ? [{ note, to: notes.get(to)?.title ?? claims.get(to) }] : [];
    }),
    closedSources: [...fromSource]
      .flatMap(([id, own]) => {
        const source = notes.get(id);
        const closed = own.every((note) => tiedTo(note).every((other) => notes.get(other)?.sourceId === id));
        return source && closed ? [{ source, primitives: own.length }] : [];
      })
      .sort((a, b) => b.primitives - a.primitives || a.source.title.localeCompare(b.source.title)),
    tagsOnce: once,
    /** What each tag used once is on. */
    tagOn: Object.fromEntries(
      [...notes.values(), ...pieces.map(({ claim, tags }) => ({ title: claim.trim() || "No claim yet", tags }))].flatMap(({ title, tags }) =>
        tags.filter((tag) => isOnce.has(tag.id)).map((tag) => [tag.id, title]),
      ),
    ),
    emptyPieces: pieces.filter((piece) => !onePiece.has(piece.id)),
    /** Those kept as notes, which use a primitive by linking to it. */
    emptyEssays: [...notes.values()].filter(
      (note) => note.kind === "atomic_essay" && !note.inInbox && !tiedTo(note).some((other) => isPrimitive(notes.get(other))),
    ),
  };
});

/** Every primitive that repeats another, each with the one it repeats. */
export const readRepeats = cache(async () => {
  const supabase = await createClient();
  const [{ notes }, texts] = await Promise.all([
    readGraph(),
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select(`id, ${noteTextColumns}`)
        .eq("in_inbox", false)
        .in("kind", [...primitiveKinds])
        .order("id")
        .range(from, to),
    ),
  ]);
  return findRepeats(texts.map((text) => ({ id: text.id, title: text.title, words: noteWords(text) }))).flatMap(({ id, of, how }) => {
    const note = notes.get(id);
    return note ? [{ note, how, of: notes.get(of)?.title }] : [];
  });
});
