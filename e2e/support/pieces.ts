import { adminClient } from "./accounts";
import { workspaceIdOf } from "./notes";

// Pieces are seeded with the secret key, like notes. They go with the account.

type SeedPiece = { claim?: string; ideas?: string[]; notes?: string[] };

export async function seedPiece(accountId: string, piece: SeedPiece = {}): Promise<string> {
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(accountId);
  const { data, error } = await admin
    .from("pieces")
    .insert({ workspace_id: workspaceId, created_by: accountId, claim: piece.claim ?? "" })
    .select("id")
    .single();
  if (error) throw error;

  if (piece.ideas?.length) {
    const ideas = await admin
      .from("piece_ideas")
      .insert(piece.ideas.map((body, position) => ({ piece_id: data.id, workspace_id: workspaceId, body, position })));
    if (ideas.error) throw ideas.error;
  }
  if (piece.notes?.length) {
    const notes = await admin
      .from("piece_notes")
      .insert(piece.notes.map((note_id) => ({ piece_id: data.id, note_id, workspace_id: workspaceId })));
    if (notes.error) throw notes.error;
  }
  return data.id;
}

/** A piece as stored: its claim, its ideas in order and its gathered note ids. */
export async function pieceOf(pieceId: string) {
  const admin = adminClient();
  const [piece, ideas, notes] = await Promise.all([
    admin.from("pieces").select("claim").eq("id", pieceId).single(),
    admin.from("piece_ideas").select("body").eq("piece_id", pieceId).order("position"),
    admin.from("piece_notes").select("note_id").eq("piece_id", pieceId),
  ]);
  if (piece.error) throw piece.error;
  if (ideas.error) throw ideas.error;
  if (notes.error) throw notes.error;
  return {
    claim: piece.data.claim,
    ideas: ideas.data.map((idea) => idea.body),
    notes: notes.data.map((note) => note.note_id).sort(),
  };
}

export async function piecesOf(accountId: string): Promise<string[]> {
  const { data, error } = await adminClient()
    .from("pieces")
    .select("id")
    .eq("created_by", accountId)
    .order("created_at");
  if (error) throw error;
  return data.map((piece) => piece.id);
}
