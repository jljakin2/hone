import { everyPage } from "@/lib/supabase/every-page";
import type { createClient } from "@/lib/supabase/server";

import { isKind, kindsOf, isSourceType, type Kind, primitiveKinds, type SourceType } from "./kinds";
import { noteLabel } from "./label";
import type { FarLink, StoneNote } from "./stones";
import { resolveLinkKeys } from "./wikilinks";

type Client = Awaited<ReturnType<typeof createClient>>;

export type Tag = { id: string; name: string };

export type NoteSummary = {
  id: string;
  title: string;
  kind: Kind | null;
  createdAt: string;
  tags: Tag[];
};

/** A note in a list, with when it last changed and, for a primitive, the source it names. */
export type ListedNote = NoteSummary & { updatedAt: string; source: string | null };

/** The same in a table, with how many it is linked to and when it was written. */
export type TabledNote = ListedNote & { links: number; writtenAt: string };

export type Note = NoteSummary & {
  body: string;
  source: string | null;
  /** Where in the source: a page, pages, a chapter or a timestamp. */
  sourcePage: string | null;
  /** Where the note sat in the vault it was brought in from, if it was. */
  sourcePath: string | null;
  /** The workspace's own source it came from, when `source` names one. */
  sourceId: string | null;
  /** What a source is. */
  sourceType: SourceType | null;
  /** Which of a vault file's lines its page keeps out of sight, once it has been saved from there. */
  scaffold: string | null;
  inInbox: boolean;
};

/** One of the workspace's own sources, as a note's page names it. */
export type SourceNote = { id: string; title: string; type: SourceType | null };

export type NoteFilters = {
  section: "inbox" | "notecards";
  kind?: Kind;
  tagId?: string;
  search?: string;
  /** Words still being typed: each is matched from its start, so a list can narrow on every key. */
  typing?: string;
  /** Only filed notes tied to no other note and gathered into no piece, the longest untouched first. */
  looseEnds?: boolean;
  limit?: number;
};

export type TagRows = { tags: Tag | null }[];

export function tagsOf(rows: TagRows): Tag[] {
  return rows
    .flatMap((row) => (row.tags ? [row.tags] : []))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Row-level security limits every query here to the signed-in person's workspace.

export async function listNotes(supabase: Client, filters: NoteFilters): Promise<TabledNote[]> {
  // `tagged` is a second, filtering join, so `tags` still lists every tag on the
  // note. Bodies are read only in the inbox, where a capture's first line
  // stands in for the title it does not have.
  const inbox = filters.section === "inbox";
  const loose = !inbox && filters.looseEnds;
  // A loose end has no row on either side of a link and none in a piece. Each
  // embed filtered to null keeps only the notes without one.
  let query = supabase
    .from("notes")
    .select(
      `id, title, ${inbox ? "body, " : ""}kind, source, written_day, created_at, updated_at, tags:note_tags(tags(id, name))${
        filters.tagId ? ", tagged:note_tags!inner(tag_id)" : ""
      }${
        loose
          ? ", linked_a:note_links!note_links_note_a_workspace_id_fkey(note_a), linked_b:note_links!note_links_note_b_workspace_id_fkey(note_b), gathered:piece_notes(piece_id), beside:piece_links(piece_id)"
          : inbox
            ? ""
            : ", links_a:note_links!note_links_note_a_workspace_id_fkey(count), links_b:note_links!note_links_note_b_workspace_id_fkey(count), links_essay:piece_links(count)"
      }`,
    )
    .eq("in_inbox", inbox);
  // Sources and atomic essays have sections of their own.
  if (!inbox) query = query.in("kind", [...primitiveKinds]);
  query = loose
    ? query.is("linked_a", null).is("linked_b", null).is("gathered", null).is("beside", null).order("updated_at", { ascending: true })
    : query.order("created_at", { ascending: false });

  if (filters.kind) query = query.eq("kind", filters.kind);
  if (filters.tagId) query = query.eq("tagged.tag_id", filters.tagId);
  if (filters.search) {
    query = query.textSearch("search", filters.search, { type: "websearch", config: "english" });
  }
  const typing = filters.typing ? startsOfWords(filters.typing) : null;
  if (typing) query = query.textSearch("search", typing, { config: "english" });
  if (filters.limit) query = query.limit(filters.limit);

  const { data, error } = await query.overrideTypes<
    {
      id: string;
      title: string;
      body?: string;
      kind: string | null;
      source: string | null;
      written_day: string | null;
      created_at: string;
      updated_at: string;
      tags: TagRows;
      links_a?: { count: number }[];
      links_b?: { count: number }[];
      links_essay?: { count: number }[];
    }[],
    { merge: false }
  >();
  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    title: noteLabel({ title: row.title, body: row.body ?? "" }),
    kind: isKind(row.kind) ? row.kind : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    source: row.source,
    links: (row.links_a?.[0]?.count ?? 0) + (row.links_b?.[0]?.count ?? 0) + (row.links_essay?.[0]?.count ?? 0),
    // As the year of days on Home counts it: a vault file's own day, or when it was made in Hone.
    writtenAt: row.written_day ?? row.created_at,
    tags: tagsOf(row.tags),
  }));
}

/**
 * What is typed, as a search for notes with a word starting with each word of
 * it: "dead li" finds "deadline" and "lines". Only letters and digits are
 * kept, so nothing typed can be read as an operator. Null when there is no
 * word in it.
 */
export function startsOfWords(typed: string): string | null {
  const words = typed.match(/[\p{L}\p{N}]+/gu);
  return words ? words.map((word) => `${word}:*`).join(" & ") : null;
}

/** How many primitives there are, whatever the list is narrowed to. */
export async function countPrimitives(supabase: Client): Promise<number> {
  const { count, error } = await supabase
    .from("notes")
    .select("id", { count: "exact", head: true })
    .eq("in_inbox", false)
    .in("kind", [...primitiveKinds]);
  if (error) throw error;
  return count ?? 0;
}

/** How many notes wait in the inbox, counted without reading them. */
export async function countInbox(supabase: Client): Promise<number> {
  const { count, error } = await supabase
    .from("notes")
    .select("id", { count: "exact", head: true })
    .eq("in_inbox", true);
  if (error) throw error;
  return count ?? 0;
}

/** A note, with where its day comes from: the file it was brought in from, or the moment it was made in Hone. */
export type DatedNote = { id: string; kind: Kind | null; inInbox: boolean; fromVault: boolean; writtenDay: string | null; createdAt: string };

/** Every note, with when it was written and without its words. */
export async function listDatedNotes(supabase: Client): Promise<DatedNote[]> {
  const rows = await everyPage((from, to) =>
    supabase
      .from("notes")
      .select("id, kind, in_inbox, source_path, written_day, created_at")
      .order("id")
      .range(from, to),
  );
  return rows.map((row) => ({
    id: row.id,
    kind: isKind(row.kind) ? row.kind : null,
    inInbox: row.in_inbox,
    fromVault: row.source_path !== null,
    writtenDay: row.written_day,
    createdAt: row.created_at,
  }));
}

/** When the writer made each link. The ones an import made are not theirs to count. */
export async function listLinkTimes(supabase: Client): Promise<string[]> {
  const rows = await everyPage((from, to) =>
    supabase.from("note_links").select("created_at").eq("imported", false).order("note_a").order("note_b").range(from, to),
  );
  return rows.map((row) => row.created_at);
}

/** Just what a note is called, for the tab: its title, or an untitled capture's first line. */
export async function getNoteTitle(supabase: Client, id: string): Promise<string | null> {
  const { data, error } = await supabase.from("notes").select("title, body").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? noteLabel(data) : null;
}

export async function getNote(supabase: Client, id: string): Promise<Note | null> {
  const { data, error } = await supabase
    .from("notes")
    .select("id, title, kind, source, source_page, source_path, source_id, source_type, scaffold, body, in_inbox, created_at, tags:note_tags(tags(id, name))")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    title: data.title,
    kind: isKind(data.kind) ? data.kind : null,
    source: data.source,
    sourcePage: data.source_page,
    sourcePath: data.source_path,
    sourceId: data.source_id,
    sourceType: isSourceType(data.source_type) ? data.source_type : null,
    scaffold: data.scaffold,
    body: data.body,
    inInbox: data.in_inbox,
    createdAt: data.created_at,
    tags: tagsOf(data.tags),
  };
}

/** Sources read at most, newest first, to suggest when the writer gives a note its source. */
const sourcesRead = 1000;

/** The sources the writer has given notes, the one used last first, then their other sources by title, each once whatever its case. */
export async function listSourceNames(supabase: Client): Promise<string[]> {
  const [given, titles] = await Promise.all([
    supabase
      .from("notes")
      .select("source")
      .not("source", "is", null)
      .order("updated_at", { ascending: false })
      .limit(sourcesRead),
    supabase.from("notes").select("source:title").eq("kind", "source").order("title").limit(sourcesRead),
  ]);
  if (given.error) throw given.error;
  if (titles.error) throw titles.error;
  const sources = new Map<string, string>();
  for (const { source } of [...given.data, ...titles.data]) {
    const key = source?.trim().toLowerCase();
    if (source && key && !sources.has(key)) sources.set(key, source.trim());
  }
  return [...sources.values()];
}

export async function listTags(supabase: Client): Promise<Tag[]> {
  const { data, error } = await supabase.from("tags").select("id, name").order("name");
  if (error) throw error;
  return data;
}

/** A tag with how many things carry it. */
export type CountedTag = Tag & { count: number };

/** Every tag by name, each with how many things carry it. */
export async function listTagsWithCounts(supabase: Client): Promise<CountedTag[]> {
  const rows = await everyPage((from, to) =>
    supabase
      .from("tags")
      .select("id, name, note_tags(count), piece_tags(count)")
      .order("name")
      .order("id")
      .range(from, to)
      .overrideTypes<{ id: string; name: string; note_tags: { count: number }[]; piece_tags: { count: number }[] }[], { merge: false }>(),
  );
  return rows.map(({ id, name, note_tags, piece_tags }) => ({ id, name, count: (note_tags[0]?.count ?? 0) + (piece_tags[0]?.count ?? 0) }));
}

type SummaryRow = {
  id: string;
  title: string;
  kind: string | null;
  source: string | null;
  source_type: string | null;
  in_inbox: boolean;
  created_at: string;
  updated_at: string;
  tags: TagRows;
};

/** A note in a list that mixes notes, sources, captures and, under a tag, the essays written in Hone (`piece`). */
export type MixedNote = NoteSummary & { piece?: true; source: string | null; sourceType: SourceType | null; inInbox: boolean; updatedAt: string };

/** Only an untitled capture is named by its text, so only those texts are read. */
export async function mixed(supabase: Client, rows: SummaryRow[]): Promise<MixedNote[]> {
  const untitled = rows.filter((row) => !row.title.trim()).map((row) => row.id);
  const bodies = new Map<string, string>();
  for (let at = 0; at < untitled.length; at += 100) {
    const { data, error } = await supabase.from("notes").select("id, body").in("id", untitled.slice(at, at + 100));
    if (error) throw error;
    for (const { id, body } of data) bodies.set(id, body);
  }
  return rows.map((row) => ({
    id: row.id,
    title: noteLabel({ title: row.title, body: bodies.get(row.id) ?? "" }),
    kind: isKind(row.kind) ? row.kind : null,
    source: row.source,
    sourceType: isSourceType(row.source_type) ? row.source_type : null,
    inInbox: row.in_inbox,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tags: tagsOf(row.tags),
  }));
}

const mixedColumns = "id, title, kind, source, source_type, in_inbox, created_at, updated_at, tags:note_tags(tags(id, name))";

/** A tag and everything under it: notes, sources and captures by title, then essays written in Hone. Null when there is no such tag. */
export async function getTagged(supabase: Client, tagId: string): Promise<{ tag: Tag; notes: MixedNote[] } | null> {
  const [tag, notes, pieces] = await Promise.all([
    supabase.from("tags").select("id, name").eq("id", tagId).maybeSingle(),
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select(`${mixedColumns}, tagged:note_tags!inner(tag_id)`)
        .eq("tagged.tag_id", tagId)
        .order("title")
        .order("id")
        .range(from, to)
        .overrideTypes<SummaryRow[], { merge: false }>(),
    ),
    everyPage((from, to) =>
      supabase
        .from("pieces")
        .select("id, claim, created_at, updated_at, tags:piece_tags(tags(id, name)), tagged:piece_tags!inner(tag_id)")
        .eq("tagged.tag_id", tagId)
        .order("id")
        .range(from, to)
        .overrideTypes<{ id: string; claim: string; created_at: string; updated_at: string; tags: TagRows }[], { merge: false }>(),
    ),
  ]);
  if (tag.error) throw tag.error;
  const essays = pieces.map((piece): MixedNote => ({
    id: piece.id,
    title: piece.claim,
    kind: "atomic_essay",
    source: null,
    sourceType: null,
    inInbox: false,
    createdAt: piece.created_at,
    updatedAt: piece.updated_at,
    tags: tagsOf(piece.tags),
    piece: true,
  }));
  return tag.data && { tag: tag.data, notes: [...(await mixed(supabase, notes)), ...essays] };
}

/** The notes that came from a source, by title. */
export async function listFromSource(supabase: Client, sourceId: string): Promise<MixedNote[]> {
  const rows = await everyPage((from, to) =>
    supabase
      .from("notes")
      .select(mixedColumns)
      .eq("source_id", sourceId)
      .order("title")
      .order("id")
      .range(from, to)
      .overrideTypes<SummaryRow[], { merge: false }>(),
  );
  return mixed(supabase, rows);
}

export type SourceSummary = {
  id: string;
  title: string;
  type: SourceType | null;
  noteCount: number;
  tags: Tag[];
  createdAt: string;
  updatedAt: string;
};

/** Every source, by title, each with how many notes came from it. */
export async function listSources(supabase: Client): Promise<SourceSummary[]> {
  const [sources, from] = await Promise.all([
    everyPage((start, end) =>
      supabase
        .from("notes")
        .select(mixedColumns)
        .eq("kind", "source")
        .eq("in_inbox", false)
        .order("title")
        .order("id")
        .range(start, end)
        .overrideTypes<SummaryRow[], { merge: false }>(),
    ),
    everyPage((start, end) =>
      supabase.from("notes").select("source_id").not("source_id", "is", null).order("id").range(start, end),
    ),
  ]);
  const counts = new Map<string, number>();
  for (const { source_id } of from) if (source_id) counts.set(source_id, (counts.get(source_id) ?? 0) + 1);
  return sources.map((row) => ({
    id: row.id,
    title: row.title,
    type: isSourceType(row.source_type) ? row.source_type : null,
    noteCount: counts.get(row.id) ?? 0,
    tags: tagsOf(row.tags),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

/** An atomic essay kept as a note: brought in from a vault, or filed as one. */
export type FinishedEssay = { id: string; title: string; updatedAt: string; fromVault: boolean; tags: Tag[] };

/** Every atomic essay kept as a note, the one last changed first. */
export async function listFinishedEssays(supabase: Client): Promise<FinishedEssay[]> {
  const rows = await everyPage((from, to) =>
    supabase
      .from("notes")
      .select("id, title, updated_at, source_path, tags:note_tags(tags(id, name))")
      .eq("kind", "atomic_essay")
      .eq("in_inbox", false)
      .order("updated_at", { ascending: false })
      .order("title")
      .order("id")
      .range(from, to),
  );
  return rows.map((row) => ({ id: row.id, title: row.title, updatedAt: row.updated_at, fromVault: row.source_path !== null, tags: tagsOf(row.tags) }));
}

type LinkedNote = { id: string; title: string; body: string; kind?: string | null; source_type?: string | null };

type LinkRow = {
  note_a: string;
  note_b: string;
  created_at: string;
  a: LinkedNote | null;
  b: LinkedNote | null;
};

const linkColumns =
  "note_a, note_b, created_at, a:notes!note_links_note_a_workspace_id_fkey(id, title, body, kind, source_type), b:notes!note_links_note_b_workspace_id_fkey(id, title, body, kind, source_type)";

/** A linked note as a stone: a capture with no title is named by its first line. */
const stone = (note: LinkedNote): StoneNote => ({ id: note.id, title: noteLabel(note), ...kindsOf(note) });

/** The notes linked to a note, most recently linked first. */
export async function getLinkedNotes(supabase: Client, noteId: string): Promise<StoneNote[]> {
  const { data, error } = await supabase
    .from("note_links")
    .select(linkColumns)
    .or(`note_a.eq.${noteId},note_b.eq.${noteId}`)
    .overrideTypes<LinkRow[], { merge: false }>();
  if (error) throw error;

  return data
    .flatMap((row) => {
      const note = row.note_a === noteId ? row.b : row.a;
      return note ? [{ note: stone(note), linkedAt: row.created_at }] : [];
    })
    // Links made in one go share a time, so the title breaks the tie.
    .sort((x, y) => y.linkedAt.localeCompare(x.linkedAt) || x.note.title.localeCompare(y.note.title))
    .map(({ note }) => note);
}

/** Each link from one of these notes to another note, seen from the first. */
export async function getLinksFrom(supabase: Client, noteIds: string[]): Promise<FarLink[]> {
  if (!noteIds.length) return [];
  const ids = noteIds.join(",");
  const { data, error } = await supabase
    .from("note_links")
    .select(linkColumns)
    .or(`note_a.in.(${ids}),note_b.in.(${ids})`)
    .overrideTypes<LinkRow[], { merge: false }>();
  if (error) throw error;

  const from = new Set(noteIds);
  return data.flatMap((row) => {
    const links: FarLink[] = [];
    if (from.has(row.note_a) && row.b) links.push({ from: row.note_a, to: stone(row.b) });
    if (from.has(row.note_b) && row.a) links.push({ from: row.note_b, to: stone(row.a) });
    return links;
  });
}

/** Which of the writer's notes each wikilink key names, by title or by the name of the file it came from. */
export async function resolveNoteLinks(supabase: Client, keys: string[]): Promise<Record<string, string | null>> {
  if (!keys.length) return {};
  // Filed notes before captures, oldest first, so two notes with one name always give the same one.
  const rows = await everyPage((from, to) =>
    supabase.from("notes").select("id, title, source_path").order("in_inbox").order("created_at").order("id").range(from, to),
  );
  return resolveLinkKeys(
    keys,
    rows.map((row) => ({ id: row.id, title: row.title, sourcePath: row.source_path })),
  );
}

/** The type of each of the writer's sources that has one, by its title in lower case: a card names its source by title. */
export async function sourceTypesByTitle(supabase: Client): Promise<Map<string, SourceType>> {
  const { data, error } = await supabase.from("notes").select("title, source_type").eq("kind", "source").not("source_type", "is", null).limit(sourcesRead);
  if (error) throw error;
  return new Map(data.flatMap((row) => (isSourceType(row.source_type) ? [[row.title.trim().toLowerCase(), row.source_type] as const] : [])));
}
