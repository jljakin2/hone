"use server";

import { revalidatePath } from "next/cache";

import { isUuid } from "@/lib/notes/note-input";
import { signedInClient } from "@/lib/supabase/signed-in";

export type BoardResult = { error?: string };
export type TrayItem = { kind: "idea" | "note"; id: string };

const unexpected = "That didn't save. Try again.";
// Postgres's code for a row whose key is already taken.
const keyTaken = "23505";

// The database keeps a card within this far of the middle of the board.
const reach = 100_000;

function onBoard(x: number, y: number) {
  return [x, y].every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= reach);
}

function refreshPieces() {
  revalidatePath("/", "layout");
}

/**
 * Takes an idea or a gathered note out of the tray and puts it on the board at
 * x, y, as the card the page made, so the card is on the board before this lands.
 */
export async function placeCard(
  pieceId: string,
  cardId: string,
  item: TrayItem,
  x: number,
  y: number,
): Promise<BoardResult> {
  if (!isUuid(pieceId) || !isUuid(cardId) || !isUuid(item.id) || !onBoard(x, y)) return { error: unexpected };
  const id = item.id.toLowerCase();

  const supabase = await signedInClient();
  const piece = await supabase.from("pieces").select("workspace_id").eq("id", pieceId).single();
  if (piece.error) return { error: unexpected };
  // The idea or note must be the piece's own: the database refuses any other.
  const { error } = await supabase
    .from("board_cards")
    .insert({
      id: cardId.toLowerCase(),
      piece_id: pieceId,
      workspace_id: piece.data.workspace_id,
      idea_id: item.kind === "idea" ? id : null,
      note_id: item.kind === "note" ? id : null,
      x,
      y,
    });
  if (error?.code === keyTaken) {
    // A retry after the card landed finds it as sent; any other card in its way is refused.
    const found = await supabase
      .from("board_cards")
      .select("id")
      .eq("id", cardId.toLowerCase())
      .eq("piece_id", pieceId)
      .eq(item.kind === "idea" ? "idea_id" : "note_id", id);
    if (found.error || !found.data.length) return { error: unexpected };
  } else if (error) {
    return { error: unexpected };
  }

  refreshPieces();
  return {};
}

export async function moveCard(pieceId: string, cardId: string, x: number, y: number): Promise<BoardResult> {
  if (!isUuid(pieceId) || !isUuid(cardId) || !onBoard(x, y)) return { error: unexpected };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("board_cards")
    .update({ x, y })
    .eq("id", cardId.toLowerCase())
    .eq("piece_id", pieceId)
    .select("id");
  if (error || !data.length) return { error: unexpected };

  refreshPieces();
  return {};
}

/** Takes a card off the board, with its arrows. Its idea or note waits in the tray again. */
export async function returnToTray(pieceId: string, cardId: string): Promise<BoardResult> {
  if (!isUuid(pieceId) || !isUuid(cardId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.from("board_cards").delete().eq("id", cardId.toLowerCase()).eq("piece_id", pieceId);
  if (error) return { error: unexpected };

  refreshPieces();
  return {};
}

export async function drawArrow(
  pieceId: string,
  fromCard: string,
  toCard: string,
): Promise<BoardResult & { arrowId?: string }> {
  if (!isUuid(pieceId) || !isUuid(fromCard) || !isUuid(toCard)) return { error: unexpected };
  const [from, to] = [fromCard.toLowerCase(), toCard.toLowerCase()];
  if (from === to) return { error: "An arrow goes from one card to another." };

  const supabase = await signedInClient();
  const piece = await supabase.from("pieces").select("workspace_id").eq("id", pieceId).single();
  if (piece.error) return { error: unexpected };
  // Both cards must be on this piece's board: the database refuses any other.
  const { data, error } = await supabase
    .from("board_arrows")
    .insert({ piece_id: pieceId, workspace_id: piece.data.workspace_id, from_card: from, to_card: to })
    .select("id")
    .single();
  if (error?.code === keyTaken) {
    // The page draws one arrow per pair of cards, so the one already there is this one, sent again by a retry.
    const found = await supabase
      .from("board_arrows")
      .select("id")
      .eq("piece_id", pieceId)
      .eq("from_card", from)
      .eq("to_card", to);
    if (found.error || !found.data.length) return { error: unexpected };
    refreshPieces();
    return { arrowId: found.data[0].id };
  }
  if (error) return { error: unexpected };

  refreshPieces();
  return { arrowId: data.id };
}

export async function removeArrow(pieceId: string, arrowId: string): Promise<BoardResult> {
  if (!isUuid(pieceId) || !isUuid(arrowId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.from("board_arrows").delete().eq("id", arrowId.toLowerCase()).eq("piece_id", pieceId);
  if (error) return { error: unexpected };

  refreshPieces();
  return {};
}
