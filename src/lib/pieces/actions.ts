"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { LinkMade, LinkResult, TagResult } from "@/lib/notes/actions";
import { isUuid, parseTagName, titleMax, titlePattern } from "@/lib/notes/note-input";
import { isKind } from "@/lib/notes/kinds";
import { tagNamed } from "@/lib/notes/tag-named";
import { signedInClient, workspaceId, type Client } from "@/lib/supabase/signed-in";

import { brainDumpMax, claimMax, ideaMax, parseClaim, parseIdea } from "./piece-input";
import { type FoundNote, noteTextColumns, noteWords } from "./queries";

export type StartState = { error?: string };
export type PieceResult = { error?: string };

const unexpected = "That didn't save. Try again.";

function refreshPieces() {
  revalidatePath("/", "layout");
}

// Postgres's code for a row whose key is already taken.
const keyTaken = "23505";

/**
 * Starts a piece with the writer's first guess at its claim, which may be
 * empty, as the piece the page made. Sent again by a retry after it had
 * landed, it opens the piece made the first time.
 */
export async function startPiece(_state: StartState, formData: FormData): Promise<StartState> {
  const rawId = formData.get("id");
  const raw = formData.get("claim") ?? "";
  if (!isUuid(rawId) || typeof raw !== "string") return { error: unexpected };
  const id = rawId.toLowerCase();
  const claim = parseClaim(raw);
  if (claim === null) return { error: `Keep the claim under ${claimMax} characters.` };

  const supabase = await signedInClient();
  const { error } = await supabase.from("pieces").insert({ id, workspace_id: await workspaceId(supabase), claim });
  if (error?.code === keyTaken) {
    // Row-level security shows the piece only if it is the writer's.
    const mine = await supabase.from("pieces").select("id").eq("id", id);
    if (mine.error || !mine.data.length) return { error: unexpected };
  } else if (error) {
    return { error: unexpected };
  }

  refreshPieces();
  redirect(`/pieces/${id}`);
}

/** Starts a piece with no claim yet and the two picked notes gathered for it. */
export async function startPieceFromNotes(noteIds: string[]): Promise<PieceResult> {
  const ids = [...new Set(noteIds.map((id) => (isUuid(id) ? id.toLowerCase() : "")))];
  if (ids.length !== 2 || ids.includes("")) return { error: "Pick two primitives." };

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

/** Keeps the brain dump exactly as the writer typed it: nothing is trimmed or changed. */
export async function saveBrainDump(pieceId: string, text: string): Promise<PieceResult> {
  if (typeof text !== "string" || text.length > brainDumpMax) {
    return { error: `Keep the brain dump under ${brainDumpMax.toLocaleString("en")} characters.` };
  }
  if (!isUuid(pieceId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("pieces")
    .update({ brain_dump: text, updated_at: new Date().toISOString() })
    .eq("id", pieceId)
    .select("id");
  if (error || !data.length) return { error: unexpected };

  // Nothing is revalidated, as with a paragraph: the open page keeps what the writer typed.
  return {};
}

/** Marks the piece done, or in progress again. Its place in the list by last change stays where it was. */
export async function markPieceDone(pieceId: string, done: boolean): Promise<PieceResult> {
  if (!isUuid(pieceId) || typeof done !== "boolean") return { error: unexpected };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("pieces")
    .update({ done_at: done ? new Date().toISOString() : null })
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

/**
 * Adds ideas at the end of the piece's list, in the order given. The page makes
 * each idea's id, so it can be edited at once; sending the same ideas again,
 * as a retry does after they landed, keeps them once. An id that is already
 * any other idea's is refused.
 */
export async function addIdeas(pieceId: string, rawIdeas: { id: string; body: string }[]): Promise<PieceResult> {
  if (!Array.isArray(rawIdeas) || rawIdeas.length === 0 || rawIdeas.length > ideasMax) return { error: unexpected };
  if (!isUuid(pieceId) || !rawIdeas.every((idea) => isUuid(idea?.id))) return { error: unexpected };
  const bodies = rawIdeas.map(({ body }) => parseIdea(body));
  const refused = bodies.findIndex((body) => !body);
  if (refused >= 0) return { error: ideaError(String(rawIdeas[refused].body)) };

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
  const rows = rawIdeas.map(({ id }, n) => ({
    id: id.toLowerCase(),
    piece_id: pieceId,
    workspace_id: piece.data.workspace_id,
    body: bodies[n] as string,
    position: start + n,
  }));
  const { error } = await supabase.from("piece_ideas").insert(rows);
  if (error?.code === keyTaken) {
    // The insert is all or nothing, so these ideas landed before only if every
    // one is in this piece. One the writer has changed since takes its new words.
    const found = await supabase
      .from("piece_ideas")
      .select("id, piece_id, body")
      .in("id", rows.map((row) => row.id));
    if (found.error) return { error: unexpected };
    const stored = new Map(found.data.map((one) => [one.id, one]));
    if (!rows.every((row) => stored.get(row.id)?.piece_id === pieceId.toLowerCase())) return { error: unexpected };
    for (const row of rows.filter((one) => stored.get(one.id)?.body !== one.body)) {
      const changed = await supabase.from("piece_ideas").update({ body: row.body }).eq("id", row.id).eq("piece_id", pieceId);
      if (changed.error) return { error: unexpected };
    }
  } else if (error) {
    return { error: unexpected };
  }

  refreshPieces();
  return {};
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

async function pieceWorkspace(supabase: Client, pieceId: string): Promise<string | undefined> {
  return (await supabase.from("pieces").select("workspace_id").eq("id", pieceId).maybeSingle()).data?.workspace_id;
}

async function tagPiece(supabase: Client, workspace: string, pieceId: string, tagId: string): Promise<TagResult> {
  const { error } = await supabase.from("piece_tags").insert({ piece_id: pieceId, tag_id: tagId, workspace_id: workspace });
  // It has the tag already, which is what was asked for.
  if (error && error.code !== keyTaken) return { error: unexpected };
  refreshPieces();
  return {};
}

export async function addPieceTag(pieceId: string, tagId: string): Promise<TagResult> {
  if (!isUuid(pieceId) || !isUuid(tagId)) return { error: unexpected };
  const supabase = await signedInClient();
  const workspace = await pieceWorkspace(supabase, pieceId);
  return workspace ? tagPiece(supabase, workspace, pieceId, tagId) : { error: unexpected };
}

/** Makes a new tag in the piece's workspace and puts it on the piece. */
export async function createPieceTag(pieceId: string, rawName: string): Promise<TagResult> {
  const name = parseTagName(rawName);
  if (!isUuid(pieceId) || !name) return { error: "Tags need a name under 60 characters." };
  const supabase = await signedInClient();
  const workspace = await pieceWorkspace(supabase, pieceId);
  const tag = workspace && (await tagNamed(supabase, workspace, name));
  if (!workspace || !tag) return { error: unexpected };
  const result = await tagPiece(supabase, workspace, pieceId, tag.id);
  return result.error ? result : { tag };
}

export async function removePieceTag(pieceId: string, tagId: string): Promise<TagResult> {
  if (!isUuid(pieceId) || !isUuid(tagId)) return { error: unexpected };
  const supabase = await signedInClient();
  const { error } = await supabase.from("piece_tags").delete().eq("piece_id", pieceId).eq("tag_id", tagId);
  if (error) return { error: unexpected };
  refreshPieces();
  return {};
}

/** Links one of the writer's notes to the piece. What the piece gathered is apart from this, and stays as it is. */
export async function linkPiece(pieceId: string, noteId: string, made?: LinkMade): Promise<LinkResult> {
  if (!isUuid(pieceId) || !isUuid(noteId)) return { error: unexpected };
  const supabase = await signedInClient();
  const workspace = await pieceWorkspace(supabase, pieceId);
  if (!workspace) return { error: unexpected };
  const { error } = await supabase.from("piece_links").insert({ piece_id: pieceId, note_id: noteId, workspace_id: workspace, ...(made && { created_at: made.created_at }) });
  if (error && error.code !== keyTaken) return { error: unexpected };
  refreshPieces();
  return {};
}

export async function unlinkPiece(pieceId: string, noteId: string): Promise<LinkResult & { made?: LinkMade }> {
  if (!isUuid(pieceId) || !isUuid(noteId)) return { error: unexpected };
  const supabase = await signedInClient();
  const { data, error } = await supabase.from("piece_links").delete().eq("piece_id", pieceId).eq("note_id", noteId).select("created_at").maybeSingle();
  if (error) return { error: unexpected };
  refreshPieces();
  return data ? { made: { ...data, imported: false } } : {};
}

const findMax = 8;

const lineMax = 160;

/** How a note starts: the first line of its words, without the marks Markdown puts round them. */
function firstLine(words: string): string {
  const line = words.split("\n").find((one) => one.trim() !== "") ?? "";
  return line
    .replace(/^\s*(?:#{1,6}|[-*+>]|\d+[.)])\s+/, "")
    .replace(/[*_`]+/g, "")
    .trim()
    .slice(0, lineMax);
}

/**
 * The writer's own notes whose title holds what they typed, without the notes
 * to leave out. Those are taken out before keeping the first few, so a note
 * that can still be picked is never crowded out. Nothing is offered unasked.
 */
export async function findNotes(
  rawQuery: string,
  leaveOutIds: string[] = [],
): Promise<{ notes: FoundNote[]; leftOut: boolean }> {
  const query = rawQuery.trim().slice(0, titleMax);
  if (!query) return { notes: [], leftOut: false };
  const leaveOut = new Set(leaveOutIds.filter(isUuid).map((id) => id.toLowerCase()));

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("notes")
    .select(`id, kind, ${noteTextColumns}`)
    .ilike("title", titlePattern(query))
    .order("title")
    .limit(findMax + leaveOut.size);
  if (error) throw error;
  const kept = data.filter((note) => !leaveOut.has(note.id));
  return {
    notes: kept.slice(0, findMax).map((note) => ({
      id: note.id,
      title: note.title,
      source: note.source,
      kind: isKind(note.kind) ? note.kind : null,
      line: firstLine(noteWords(note)),
    })),
    leftOut: kept.length < data.length,
  };
}

const linesMax = 60;

/**
 * The source and the first line of the writer's own notes, by id, for a list
 * that has only their titles: a title alone seldom says which note it is.
 */
export async function noteLines(ids: string[]): Promise<Record<string, { source: string | null; line: string }>> {
  const wanted = [...new Set(ids.filter(isUuid).map((id) => id.toLowerCase()))].slice(0, linesMax);
  if (!wanted.length) return {};
  const supabase = await signedInClient();
  const { data, error } = await supabase.from("notes").select(`id, ${noteTextColumns}`).in("id", wanted);
  if (error) throw error;
  return Object.fromEntries(data.map((note) => [note.id, { source: note.source, line: firstLine(noteWords(note)) }]));
}
