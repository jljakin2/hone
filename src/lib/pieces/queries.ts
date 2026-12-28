import { isKind, kindsOf, type Kind, type SourceType } from "@/lib/notes/kinds";
import { sourceTypesByTitle } from "@/lib/notes/queries";
import { excerptOf, noteLabel } from "@/lib/notes/label";
import { type Tag, type TagRows, tagsOf } from "@/lib/notes/queries";
import { sourceMax } from "@/lib/notes/note-input";
import type { StoneNote } from "@/lib/notes/stones";
import { everyPage } from "@/lib/supabase/every-page";
import type { createClient } from "@/lib/supabase/server";
import { fits, sourceSectionOf, withoutLinks } from "@/lib/vault/parse";
import { sourceAsKept, splitScaffold, wordsOnly } from "@/lib/vault/scaffold";

import type { BoardArrow } from "./board-order";
import type { Paragraph, Sentence } from "./sentences";
import { type Step, stepOf } from "./step";

type Client = Awaited<ReturnType<typeof createClient>>;

export type PieceSummary = {
  id: string;
  claim: string;
  updatedAt: string;
  ideaCount: number;
  noteCount: number;
  /** Where the writer left off. */
  step: Step;
  /** When the writer marked it done; null while it is in progress. */
  doneAt: string | null;
  tags: Tag[];
};

export type Idea = { id: string; body: string };

export type GatheredNote = { id: string; title: string; kind: Kind | null };
/** A note found for a list to pick from, with what tells it from its neighbours: where it is from and how it starts. */
export type FoundNote = GatheredNote & { source?: string | null; line?: string };
/** A note with the ids of its tags. */
export type TaggedNote = GatheredNote & { tagIds: string[] };

export type TagCount = { id: string; name: string; noteCount: number };

export type BoardCard = { id: string; ideaId: string | null; noteId: string | null; x: number; y: number };

export type Board = { cards: BoardCard[]; arrows: BoardArrow[] };

export type Piece = {
  id: string;
  claim: string;
  doneAt: string | null;
  /** The writer's own words, kept exactly as typed. */
  brainDump: string;
  ideas: Idea[];
  notes: GatheredNote[];
};

// Row-level security limits every query here to the signed-in person's workspace.

type Count = { count: number }[];
const countOf = (rows: Count) => rows[0]?.count ?? 0;

/** The writer's pieces, the one last changed first, each with the step it is on. `inProgress` leaves out the done ones. */
export async function listPieces(
  supabase: Client,
  { limit, inProgress }: { limit?: number; inProgress?: boolean } = {},
): Promise<PieceSummary[]> {
  let query = supabase
    .from("pieces")
    .select(
      "id, claim, updated_at, done_at, ideas:piece_ideas(count), notes:piece_notes(count), cards:board_cards!board_cards_piece_id_workspace_id_fkey(count), paragraphs:piece_paragraphs!piece_paragraphs_piece_id_workspace_id_fkey(count), tags:piece_tags(tags(id, name))",
    )
    .order("updated_at", { ascending: false });
  if (inProgress) query = query.is("done_at", null);
  if (limit) query = query.limit(limit);

  const { data, error } = await query.overrideTypes<
    { id: string; claim: string; updated_at: string; done_at: string | null; ideas: Count; notes: Count; cards: Count; paragraphs: Count; tags: TagRows }[],
    { merge: false }
  >();
  if (error) throw error;

  return data.map((row) => ({
    id: row.id,
    claim: row.claim,
    updatedAt: row.updated_at,
    ideaCount: countOf(row.ideas),
    noteCount: countOf(row.notes),
    step: stepOf({ noteCount: countOf(row.notes), cardCount: countOf(row.cards), paragraphCount: countOf(row.paragraphs) }),
    doneAt: row.done_at,
    tags: tagsOf(row.tags),
  }));
}

/** The furthest step a piece has anything in: where the writer left off. Null when it is not the writer's to see. */
export async function getPieceStep(supabase: Client, id: string): Promise<Step | null> {
  const { data, error } = await supabase
    .from("pieces")
    .select(
      "notes:piece_notes(count), cards:board_cards!board_cards_piece_id_workspace_id_fkey(count), paragraphs:piece_paragraphs!piece_paragraphs_piece_id_workspace_id_fkey(count)",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ notes: Count; cards: Count; paragraphs: Count } | null, { merge: false }>();
  if (error) throw error;
  if (!data) return null;
  return stepOf({ noteCount: countOf(data.notes), cardCount: countOf(data.cards), paragraphCount: countOf(data.paragraphs) });
}

/** When each of the writer's pieces was marked done; null for one in progress. */
export async function listDoneTimes(supabase: Client): Promise<(string | null)[]> {
  const rows = await everyPage((from, to) => supabase.from("pieces").select("done_at").order("id").range(from, to));
  return rows.map((row) => row.done_at);
}

/** A piece with its ideas in the writer's order and the notes gathered for it. */
export async function getPiece(supabase: Client, id: string): Promise<Piece | null> {
  const { data, error } = await supabase
    .from("pieces")
    .select(
      "id, claim, done_at, brain_dump, ideas:piece_ideas(id, body, position, created_at), notes:piece_notes(created_at, note:notes(id, title, kind))",
    )
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<
      {
        id: string;
        claim: string;
        done_at: string | null;
        brain_dump: string;
        ideas: { id: string; body: string; position: number; created_at: string }[];
        notes: { created_at: string; note: { id: string; title: string; kind: string | null } | null }[];
      } | null,
      { merge: false }
    >();
  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    claim: data.claim,
    doneAt: data.done_at,
    brainDump: data.brain_dump,
    ideas: data.ideas
      .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
      .map(({ id, body }) => ({ id, body })),
    notes: data.notes
      // Notes gathered in one go share a time, so the title breaks the tie.
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || (a.note?.title ?? "").localeCompare(b.note?.title ?? ""))
      .flatMap(({ note }) => (note ? [{ id: note.id, title: note.title, kind: isKind(note.kind) ? note.kind : null }] : [])),
  };
}

/** A gathered note with the source the writer gave it and where in it. */
export type SourcedNote = { id: string; title: string; source: string | null; sourcePage: string | null };

/** The notes gathered for a piece, each with its source and page. */
export async function listPieceSources(supabase: Client, pieceId: string): Promise<SourcedNote[]> {
  const { data, error } = await supabase
    .from("piece_notes")
    .select("note:notes(id, title, source, source_page)")
    .eq("piece_id", pieceId)
    .overrideTypes<
      { note: { id: string; title: string; source: string | null; source_page: string | null } | null }[],
      { merge: false }
    >();
  if (error) throw error;
  return data.flatMap(({ note }) =>
    note ? [{ id: note.id, title: note.title, source: note.source, sourcePage: note.source_page }] : [],
  );
}

/** Just the claim, for the way back to a piece from a note. */
export async function getPieceClaim(supabase: Client, id: string): Promise<{ id: string; claim: string } | null> {
  const { data, error } = await supabase.from("pieces").select("id, claim").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

export type EssayUsing = { id: string; claim: string; done: boolean };

/** The tags the writer put on a piece, and the notes they linked to it, the one linked last first. */
export async function getPieceTies(supabase: Client, pieceId: string): Promise<{ tags: Tag[]; linked: StoneNote[] }> {
  const [tags, links] = await Promise.all([
    supabase.from("piece_tags").select("tags(id, name)").eq("piece_id", pieceId),
    supabase
      .from("piece_links")
      .select("created_at, note:notes(id, title, body, kind, source_type)")
      .eq("piece_id", pieceId)
      .order("created_at", { ascending: false })
      .overrideTypes<{ note: { id: string; title: string; body: string; kind?: string | null; source_type?: string | null } | null }[], { merge: false }>(),
  ]);
  if (tags.error) throw tags.error;
  if (links.error) throw links.error;
  return { tags: tagsOf(tags.data), linked: links.data.flatMap(({ note }) => (note ? [{ id: note.id, title: noteLabel(note), ...kindsOf(note) }] : [])) };
}

/** The essays that gathered this note or are linked to it, the one last changed first. */
export async function listEssaysUsing(supabase: Client, noteId: string): Promise<EssayUsing[]> {
  type Row = { piece: { id: string; claim: string; updated_at: string; done_at: string | null } | null };
  const [gathered, linked] = await Promise.all(
    (["piece_notes", "piece_links"] as const).map((table) =>
      supabase.from(table).select("piece:pieces(id, claim, updated_at, done_at)").eq("note_id", noteId).overrideTypes<Row[], { merge: false }>(),
    ),
  );
  if (gathered.error) throw gathered.error;
  if (linked.error) throw linked.error;
  return [...new Map([...gathered.data, ...linked.data].flatMap(({ piece }) => (piece ? [[piece.id, piece] as const] : []))).values()]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map((piece) => ({ id: piece.id, claim: piece.claim, done: piece.done_at !== null }));
}

/** The writer's tags, by name, each with how many notes are under it. */
export async function listTagCounts(supabase: Client): Promise<TagCount[]> {
  const { data, error } = await supabase
    .from("tags")
    .select("id, name, notes:note_tags(count)")
    .order("name")
    .overrideTypes<{ id: string; name: string; notes: { count: number }[] }[], { merge: false }>();
  if (error) throw error;
  return data.map((tag) => ({ id: tag.id, name: tag.name, noteCount: tag.notes[0]?.count ?? 0 }));
}

// The API returns at most 1,000 rows per request.
const pageSize = 1000;

type TaggedRow = { id: string; title: string; kind: string | null; tagged: { tag_id: string }[] };

/** Every note with at least one tag, by title, with its tags: Gather lists those under the ticked tags itself. */
export async function listTaggedNotes(supabase: Client): Promise<TaggedNote[]> {
  const rows: TaggedRow[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("notes")
      .select("id, title, kind, tagged:note_tags!inner(tag_id)")
      .order("title")
      .order("id")
      .range(from, from + pageSize - 1)
      .overrideTypes<TaggedRow[], { merge: false }>();
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows.map((note) => ({
    id: note.id,
    title: note.title,
    kind: isKind(note.kind) ? note.kind : null,
    tagIds: note.tagged.map((tag) => tag.tag_id),
  }));
}

/** The piece's whiteboard: the cards on it, where they sit, and the arrows between them. */
export async function getBoard(supabase: Client, pieceId: string): Promise<Board> {
  const [cards, arrows] = await Promise.all([
    supabase.from("board_cards").select("id, idea_id, note_id, x, y").eq("piece_id", pieceId),
    supabase.from("board_arrows").select("id, from_card, to_card").eq("piece_id", pieceId).order("created_at"),
  ]);
  if (cards.error) throw cards.error;
  if (arrows.error) throw arrows.error;

  return {
    cards: cards.data.map((card) => ({ id: card.id, ideaId: card.idea_id, noteId: card.note_id, x: card.x, y: card.y })),
    arrows: arrows.data.map((arrow) => ({ id: arrow.id, from: arrow.from_card, to: arrow.to_card })),
  };
}

export type StoredParagraph = Paragraph & { id: string; ideaId: string | null; noteId: string | null; revision: number };

type SentenceRow = {
  id: string;
  position: number | null;
  gap: string;
  chosen_try: string;
  tries: { id: string; body: string; position: number }[];
};

function sentenceFrom(row: SentenceRow): Sentence {
  return {
    id: row.id,
    gap: row.gap,
    chosen: row.chosen_try,
    tries: [...row.tries].sort((a, b) => a.position - b.position).map(({ id, body }) => ({ id, body })),
  };
}

const paragraphColumns =
  "id, idea_id, note_id, revision, sentences:paragraph_sentences(id, position, gap, chosen_try, tries:sentence_tries!sentence_tries_sentence_id_workspace_id_fkey(id, body, position))";

type ParagraphRow = { id: string; idea_id: string | null; note_id: string | null; revision: number; sentences: SentenceRow[] };

function paragraphFrom(row: ParagraphRow): StoredParagraph {
  const placed = row.sentences.filter((one) => one.position !== null);
  return {
    id: row.id,
    ideaId: row.idea_id,
    noteId: row.note_id,
    revision: row.revision,
    placed: placed.sort((a, b) => (a.position as number) - (b.position as number)).map(sentenceFrom),
    taken: row.sentences.filter((one) => one.position === null).map(sentenceFrom),
  };
}

/** What the writer wrote under the piece's points: each paragraph's sentences and every try at them. */
export async function getParagraphs(supabase: Client, pieceId: string): Promise<StoredParagraph[]> {
  const { data, error } = await supabase
    .from("piece_paragraphs")
    .select(paragraphColumns)
    .eq("piece_id", pieceId)
    .order("created_at")
    .overrideTypes<ParagraphRow[], { merge: false }>();
  if (error) throw error;
  return data.map(paragraphFrom);
}

/** One paragraph as stored, or null if it is not there or not the writer's. */
export async function getParagraph(supabase: Client, paragraphId: string): Promise<StoredParagraph | null> {
  const { data, error } = await supabase
    .from("piece_paragraphs")
    .select(paragraphColumns)
    .eq("id", paragraphId)
    .maybeSingle()
    .overrideTypes<ParagraphRow, { merge: false }>();
  if (error) throw error;
  return data && paragraphFrom(data);
}

type NoteText = { title: string; body: string | null; source: string | null; source_path: string | null; scaffold: string | null };

/** What a card needs of a note to show its words. */
export const noteTextColumns = "title, body, source, source_path, scaffold";

/**
 * A note's words as a card beside the page shows them: without the lines a
 * vault file opens and closes with, as its own page cuts them
 * (lib/vault/scaffold.ts), and with its links as plain words. Nothing stored
 * changes.
 */
export function noteWords(note: NoteText): string {
  const { visible } = splitScaffold(note.body ?? "", {
    title: note.title ?? "",
    source: note.source ?? "",
    fromVault: Boolean(note.source_path),
    shape: note.scaffold,
  });
  return withoutLinks(visible).text;
}

/** A note's own words and nothing the vault put round them, its Source section included (lib/vault/scaffold.ts), with links as plain words. */
export function ownWords(note: NoteText): string {
  return withoutLinks(wordsOnly(note.body ?? "", { title: note.title ?? "", source: note.source ?? "", shape: note.scaffold })).text;
}

/** How a note's own words start, for a card or a line in a list. */
export const noteOpening = (note: NoteText): string => excerptOf(ownWords(note));

/**
 * What a card says a note is from: its source, or where that is empty the
 * first line of the text's Source section, which can hold several. A bare
 * address names nothing, and prose too long for a source is not one.
 */
export function sourceOnCard(note: NoteText): string | null {
  const kept = note.source?.trim();
  if (kept) return kept;
  const said = sourceAsKept(sourceSectionOf(note.body ?? "", Infinity)?.raw ?? "");
  return /^<?https?:\/\/\S+$/i.test(said) ? null : fits(said, sourceMax);
}

/** What the card of a note shows: how its own words start, empty where it has none, and what it is from. */
export type CardText = { words: string; source: string | null; sourceType?: SourceType };

/** The cards of these notes, by id. */
export async function getCards(supabase: Client, ids: string[]): Promise<Map<string, CardText>> {
  // As many as an address holds at a time.
  const some = Array.from({ length: Math.ceil(ids.length / 100) }, (_, at) => ids.slice(at * 100, (at + 1) * 100));
  const read = await Promise.all(some.map((part) => getNoteTexts(supabase, part)));
  const cards = read.flat().map((note) => [note.id, { words: noteOpening(note), source: sourceOnCard(note) }] as const);
  const types = cards.some(([, card]) => card.source) ? await sourceTypesByTitle(supabase) : null;
  return new Map(
    cards.map(([id, card]) => {
      const sourceType = card.source ? types?.get(card.source.toLowerCase()) : undefined;
      return [id, { ...card, ...(sourceType && { sourceType }) }];
    }),
  );
}

/** The words of these notes, by id, to read beside the page. */
export async function getNoteBodies(supabase: Client, ids: string[]): Promise<Map<string, string>> {
  return new Map((await getNoteTexts(supabase, ids)).map((note) => [note.id, noteWords(note)]));
}

async function getNoteTexts(supabase: Client, ids: string[]) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from("notes").select(`id, ${noteTextColumns}`).in("id", ids);
  if (error) throw error;
  return data;
}
