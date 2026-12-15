"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isUuid, titleMax, titlePattern } from "@/lib/notes/note-input";
import { isKind } from "@/lib/notes/kinds";
import { signedInClient, workspaceId } from "@/lib/supabase/signed-in";

import { claimMax, ideaMax, parseClaim, parseIdea } from "./piece-input";
import type { GatheredNote, Idea } from "./queries";

export type StartState = { error?: string };
export type PieceResult = { error?: string };
export type IdeasResult = { error?: string; ideas?: Idea[] };

const unexpected = "That didn't save. Try again.";

function refreshPieces() {
  revalidatePath("/", "layout");
}

/** Starts a piece with the writer's first guess at its claim, which may be empty. */
export async function startPiece(_state: StartState, formData: FormData): Promise<StartState> {
  const raw = formData.get("claim") ?? "";
  if (typeof raw !== "string") return { error: unexpected };
  const claim = parseClaim(raw);
  if (claim === null) return { error: `Keep the claim under ${claimMax} characters.` };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("pieces")
    .insert({ workspace_id: await workspaceId(supabase), claim })
    .select("id")
    .single();
  if (error) return { error: unexpected };

  refreshPieces();
  redirect(`/pieces/${data.id}`);
}

/** Starts a piece with no claim yet and the two picked notes gathered for it. */
export async function startPieceFromNotes(noteIds: string[]): Promise<PieceResult> {
  const ids = [...new Set(noteIds.map((id) => (isUuid(id) ? id.toLowerCase() : "")))];
  if (ids.length !== 2 || ids.includes("")) return { error: "Pick two notes." };

  // One transaction: the piece and its two notes are made together or not at all.
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("start_piece_from_notes", {
    note_ids: ids,
  });
  if (error) return { error: unexpected };

  refreshPieces();
  redirect(`/pieces/${data}`);
}

export async function saveClaim(pieceId: string, rawClaim: string): Promise<PieceResult> {
  const claim = parseClaim(rawClaim);
  if (claim === null) return { error: `Keep the claim under ${claimMax} characters.` };
  if (!isUuid(pieceId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("pieces")
    .update({ claim, updated_at: new Date().toISOString() })
    .eq("id", pieceId)
    .select("id");
  if (error || !data.length) return { error: unexpected };

  refreshPieces();
  return {};
}

function ideaError(rawBody: string) {
  return rawBody.trim() ? `Keep an idea under ${ideaMax} characters.` : "Write the idea first.";
}

// Ideas typed in quick succession are sent together, at most this many at once.
const ideasMax = 100;

/** Adds ideas at the end of the piece's list, in the order given. */
export async function addIdeas(pieceId: string, rawBodies: string[]): Promise<IdeasResult> {
  if (!Array.isArray(rawBodies) || rawBodies.length === 0 || rawBodies.length > ideasMax) return { error: unexpected };
  const bodies = rawBodies.map((raw) => (typeof raw === "string" ? parseIdea(raw) : null));
  const refused = bodies.findIndex((body) => !body);
  if (refused >= 0) return { error: ideaError(String(rawBodies[refused])) };
  if (!isUuid(pieceId)) return { error: unexpected };

  const supabase = await signedInClient();
  const piece = await supabase.from("pieces").select("workspace_id").eq("id", pieceId).single();
  if (piece.error) return { error: unexpected };
  const last = await supabase
    .from("piece_ideas")
    .select("position")
    .eq("piece_id", pieceId)
    .order("position", { ascending: false })
    .limit(1);
  if (last.error) return { error: unexpected };

  const start = (last.data[0]?.position ?? -1) + 1;
  const { data, error } = await supabase
    .from("piece_ideas")
    .insert(
      bodies.map((body, n) => ({
        piece_id: pieceId,
        workspace_id: piece.data.workspace_id,
        body: body as string,
        position: start + n,
      })),
    )
    .select("id, body, position");
  if (error) return { error: unexpected };

  refreshPieces();
  return {
    ideas: [...data].sort((a, b) => a.position - b.position).map(({ id, body }) => ({ id, body })),
  };
}

export async function updateIdea(pieceId: string, ideaId: string, rawBody: string): Promise<PieceResult> {
  const body = parseIdea(rawBody);
  if (!body) return { error: ideaError(rawBody) };
  if (!isUuid(pieceId) || !isUuid(ideaId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("piece_ideas")
    .update({ body })
    .eq("id", ideaId)
    .eq("piece_id", pieceId)
    .select("id");
  if (error || !data.length) return { error: unexpected };

  refreshPieces();
  return {};
}

export async function removeIdea(pieceId: string, ideaId: string): Promise<PieceResult> {
  if (!isUuid(pieceId) || !isUuid(ideaId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.from("piece_ideas").delete().eq("id", ideaId).eq("piece_id", pieceId);
  if (error) return { error: unexpected };

  refreshPieces();
  return {};
}

/** Stores the ideas in the order given, first to last. The list must hold every idea of the piece. */
export async function reorderIdeas(pieceId: string, ideaIds: string[]): Promise<PieceResult> {
  if (!isUuid(pieceId) || !ideaIds.every(isUuid)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.rpc("reorder_piece_ideas", {
    piece: pieceId,
    idea_ids: ideaIds,
  });
  if (error) return { error: unexpected };

  refreshPieces();
  return {};
}

/** Adds one of the writer's notes to the piece. Adding it twice keeps it once. */
export async function gatherNote(pieceId: string, noteId: string): Promise<PieceResult> {
  if (!isUuid(pieceId) || !isUuid(noteId)) return { error: unexpected };

  const supabase = await signedInClient();
  const piece = await supabase.from("pieces").select("workspace_id").eq("id", pieceId).single();
  if (piece.error) return { error: unexpected };
  // The note must be in the piece's workspace: the database refuses any other.
  const { error } = await supabase
    .from("piece_notes")
    .upsert(
      { piece_id: pieceId, note_id: noteId.toLowerCase(), workspace_id: piece.data.workspace_id },
      { onConflict: "piece_id,note_id", ignoreDuplicates: true },
    );
  if (error) return { error: unexpected };

  refreshPieces();
  return {};
}

/** Takes a note out of the piece. The note itself stays. */
export async function removeGatheredNote(pieceId: string, noteId: string): Promise<PieceResult> {
  if (!isUuid(pieceId) || !isUuid(noteId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase
    .from("piece_notes")
    .delete()
    .eq("piece_id", pieceId)
    .eq("note_id", noteId.toLowerCase());
  if (error) return { error: unexpected };

  refreshPieces();
  return {};
}

const findMax = 8;

/**
 * The writer's own notes whose title holds what they typed, without the notes
 * to leave out. Those are taken out before keeping the first few, so a note
 * that can still be picked is never crowded out. Nothing is offered unasked.
 */
export async function findNotes(
  rawQuery: string,
  leaveOutIds: string[] = [],
): Promise<{ notes: GatheredNote[]; leftOut: boolean }> {
  const query = rawQuery.trim().slice(0, titleMax);
  if (!query) return { notes: [], leftOut: false };
  const leaveOut = new Set(leaveOutIds.filter(isUuid).map((id) => id.toLowerCase()));

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("notes")
    .select("id, title, kind")
    .ilike("title", titlePattern(query))
    .order("title")
    .limit(findMax + leaveOut.size);
  if (error) throw error;
  const kept = data.filter((note) => !leaveOut.has(note.id));
  return {
    notes: kept.slice(0, findMax).map((note) => ({ ...note, kind: isKind(note.kind) ? note.kind : null })),
    leftOut: kept.length < data.length,
  };
}
