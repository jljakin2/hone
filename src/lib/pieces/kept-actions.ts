"use server";

import { revalidatePath } from "next/cache";

import { changedSomewhereElse, type SaveResult, someoneElseSignedIn } from "@/lib/kept-store";
import { isUuid } from "@/lib/notes/note-input";
import { type Client, signedInAs } from "@/lib/supabase/signed-in";
import { changedElsewhere } from "@/lib/token";

import {
  claimToken,
  dumpToken,
  ideasToken,
  isKeptClaim,
  isKeptDump,
  isKeptIdeas,
  isKeptParagraph,
  type KeptClaim,
  type KeptDump,
  type KeptIdeas,
  type KeptParagraph,
  type ParagraphPlace,
  paragraphToken,
  pieceGone,
} from "./kept";
import { brainDumpMax, claimMax, ideaMax, parseClaim, parseIdea } from "./piece-input";
import { getParagraph, getParagraphs } from "./queries";
import { saveParagraph } from "./write-actions";

// Saves from the kept stores (components/pieces/piece-store.ts). Each takes
// the writer the words belong to, the words whole, and the copies of the
// server's words the device has seen (`bases`). A save whose words would
// overwrite a copy changed somewhere else is refused as a conflict and sent
// the server's copy; the device keeps its own aside. Sent twice, a save
// leaves the same words once.

// Tried again on its own.
const later = { error: "Not saved yet." };
// Sending the same words again would not change the answer.
const unreadable = { error: "These words could not be kept from this page. Copy them out and reload.", refused: true as const };
const someoneElse = { error: someoneElseSignedIn, refused: true as const };
const gone = { error: pieceGone, refused: true as const };

function conflict<T>(current: T): SaveResult<T> {
  return { error: changedSomewhereElse, refused: true, conflict: true, current };
}

/** The piece's row, or why there is none: gone for good, or not reached this time. */
async function pieceRow(supabase: Client, pieceId: string) {
  const { data, error } = await supabase.from("pieces").select("claim, brain_dump, workspace_id").eq("id", pieceId).maybeSingle();
  if (error) return later;
  if (!data) return gone;
  return { row: data };
}

export async function keepClaim(writer: string, pieceId: string, value: KeptClaim): Promise<SaveResult<KeptClaim>> {
  if (!isUuid(pieceId) || !isKeptClaim(value)) return unreadable;
  const claim = parseClaim(value.claim);
  if (claim === null) return { error: `Keep the claim under ${claimMax} characters.`, refused: true };

  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  const found = await pieceRow(supabase, pieceId);
  if (!("row" in found)) return found;
  if (changedElsewhere(claimToken(found.row.claim), claimToken(claim), value.bases)) return conflict({ claim: found.row.claim });
  if (found.row.claim === claim) return { token: claimToken(claim) };

  const { data, error } = await supabase
    .from("pieces")
    .update({ claim, updated_at: new Date().toISOString() })
    .eq("id", pieceId)
    .select("id");
  if (error) return later;
  if (!data.length) return gone;
  // The sidebar and the list of essays name the essay by its claim.
  revalidatePath("/", "layout");
  return { token: claimToken(claim) };
}

/** Keeps the brain dump exactly as the writer typed it: nothing is trimmed or changed. */
export async function keepBrainDump(writer: string, pieceId: string, value: KeptDump): Promise<SaveResult<KeptDump>> {
  if (!isUuid(pieceId) || !isKeptDump(value)) return unreadable;
  if (value.text.length > brainDumpMax) {
    return { error: `Keep the brain dump under ${brainDumpMax.toLocaleString("en")} characters.`, refused: true };
  }

  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  const found = await pieceRow(supabase, pieceId);
  if (!("row" in found)) return found;
  if (changedElsewhere(dumpToken(found.row.brain_dump), dumpToken(value.text), value.bases)) return conflict({ text: found.row.brain_dump });
  if (found.row.brain_dump === value.text) return { token: dumpToken(value.text) };

  const { data, error } = await supabase
    .from("pieces")
    .update({ brain_dump: value.text, updated_at: new Date().toISOString() })
    .eq("id", pieceId)
    .select("id");
  if (error) return later;
  if (!data.length) return gone;
  return { token: dumpToken(value.text) };
}

// As many ideas as one piece takes from a page.
const ideasMost = 500;

/**
 * Makes the piece's ideas the list given, in its order: new ones are added,
 * changed ones take their new words, and ones no longer in the list are taken
 * out. An idea emptied and not yet taken out is left as the server has it.
 */
export async function keepIdeas(writer: string, pieceId: string, value: KeptIdeas): Promise<SaveResult<KeptIdeas>> {
  if (!isUuid(pieceId) || !isKeptIdeas(value) || value.ideas.length > ideasMost) return unreadable;
  const ideas = value.ideas.map((idea) => ({ id: idea.id.toLowerCase(), body: parseIdea(idea.body), raw: idea.body }));
  if (new Set(ideas.map((idea) => idea.id)).size !== ideas.length) return unreadable;
  if (ideas.some((idea) => idea.raw.trim().length > ideaMax)) return { error: `Keep an idea under ${ideaMax} characters.`, refused: true };

  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  const found = await pieceRow(supabase, pieceId);
  if (!("row" in found)) return found;
  const read = () =>
    supabase.from("piece_ideas").select("id, body, position, created_at").eq("piece_id", pieceId).order("position").order("created_at");
  const stored = await read();
  if (stored.error) return later;
  const before = stored.data.map(({ id, body }) => ({ id, body }));
  const sending = ideas.flatMap(({ id, body }) => (body ? [{ id, body }] : []));
  if (changedElsewhere(ideasToken(before), ideasToken(sending), value.bases)) return conflict({ ideas: before });

  const has = new Map(before.map((idea) => [idea.id, idea.body]));
  const wanted = new Set(ideas.map((idea) => idea.id));
  const removed = before.filter((idea) => !wanted.has(idea.id)).map((idea) => idea.id);
  if (removed.length) {
    const { error } = await supabase.from("piece_ideas").delete().eq("piece_id", pieceId).in("id", removed);
    if (error) return later;
  }
  const added = sending.filter((idea) => !has.has(idea.id));
  if (added.length) {
    const last = stored.data.reduce((most, idea) => Math.max(most, idea.position), -1);
    const { error } = await supabase.from("piece_ideas").insert(
      added.map((idea, n) => ({ ...idea, piece_id: pieceId, workspace_id: found.row.workspace_id, position: last + 1 + n })),
    );
    // An id that is another piece's idea, or anything else the database will not take.
    if (error) return error.code === "23505" || error.code === "23514" ? unreadable : later;
  }
  for (const idea of sending.filter((one) => has.has(one.id) && has.get(one.id) !== one.body)) {
    const { error } = await supabase.from("piece_ideas").update({ body: idea.body }).eq("id", idea.id).eq("piece_id", pieceId);
    if (error) return later;
  }
  // The writer's order, with an emptied idea in the place it has on the page.
  const order = ideas.filter((idea) => idea.body || has.has(idea.id)).map((idea) => idea.id);
  const unmoved = before.filter((idea) => wanted.has(idea.id)).map((idea) => idea.id);
  if (added.length || order.some((id, n) => id !== unmoved[n])) {
    const { error } = await supabase.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids: order });
    if (error) return later;
  }

  const after = await read();
  if (after.error) return later;
  // The other steps show the ideas too.
  if (ideasToken(after.data) !== ideasToken(before) || after.data.some((idea, n) => idea.id !== before[n]?.id)) revalidatePath("/", "layout");
  return { token: ideasToken(after.data) };
}

/** The place a new paragraph goes: as asked, or under no card if its idea or primitive has left the piece. */
async function stillThere(supabase: Client, pieceId: string, place: ParagraphPlace): Promise<ParagraphPlace | null> {
  if (place.ideaId) {
    const { data, error } = await supabase.from("piece_ideas").select("id").eq("id", place.ideaId).eq("piece_id", pieceId);
    if (error) return null;
    return data.length ? place : { ...place, ideaId: null };
  }
  if (place.noteId) {
    const { data, error } = await supabase.from("piece_notes").select("note_id").eq("note_id", place.noteId).eq("piece_id", pieceId);
    if (error) return null;
    return data.length ? place : { ...place, noteId: null };
  }
  return place;
}

/**
 * `under` is what the page keeps the paragraph by, and is not read here. A
 * paragraph not saved yet has an id the page made; if another page saved the
 * first words under the same idea or primitive meanwhile, that paragraph is
 * the server's copy.
 */
export async function keepParagraph(writer: string, under: string, value: KeptParagraph): Promise<SaveResult<KeptParagraph>> {
  if (typeof under !== "string" || !isKeptParagraph(value)) return unreadable;
  const { pieceId, paragraph } = value;

  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  let stored;
  let place = value.place;
  try {
    stored = await getParagraph(supabase, place.id);
    if (!stored && (place.ideaId || place.noteId)) {
      const other = (await getParagraphs(supabase, pieceId)).find((one) =>
        place.ideaId ? one.ideaId === place.ideaId : one.noteId === place.noteId,
      );
      if (other) {
        stored = other;
        place = { id: other.id, ideaId: other.ideaId, noteId: other.noteId };
      }
    }
  } catch {
    return later;
  }
  const theirs = place.id !== value.place.id;
  if (stored && (theirs || changedElsewhere(paragraphToken(stored), paragraphToken(paragraph), value.bases))) {
    return conflict({ pieceId, place, paragraph: { placed: stored.placed, taken: stored.taken } });
  }

  // Its idea or primitive left the essay while these words waited: they are kept all the same, under no card.
  const at = stored ? place : await stillThere(supabase, pieceId, place);
  if (!at) return later;
  const result = await saveParagraph(pieceId, at, paragraph, stored?.revision ?? 0);
  if (result.gone) return gone;
  if (result.error && result.refused) return { error: result.error, refused: true };
  // Changed between the read and the write: the next try reads it again.
  if (result.error) return later;
  return { token: paragraphToken(paragraph) };
}
