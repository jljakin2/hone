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

// A card on the board is an idea, named by its text, or a gathered note, by its id.
type SeedCard = ({ idea: string } | { note: string }) & { x: number; y: number };

/** Puts cards on a piece's board, and arrows between them by their place in the list. Returns the card ids. */
export async function seedBoard(pieceId: string, cards: SeedCard[], arrows: [number, number][] = []): Promise<string[]> {
  const admin = adminClient();
  const piece = await admin.from("pieces").select("workspace_id").eq("id", pieceId).single();
  if (piece.error) throw piece.error;
  const ideas = await admin.from("piece_ideas").select("id, body").eq("piece_id", pieceId);
  if (ideas.error) throw ideas.error;
  const ideaId = (body: string) => ideas.data.find((idea) => idea.body === body)?.id;

  const ids: string[] = [];
  for (const card of cards) {
    const { data, error } = await admin
      .from("board_cards")
      .insert({
        piece_id: pieceId,
        workspace_id: piece.data.workspace_id,
        idea_id: "idea" in card ? ideaId(card.idea) : null,
        note_id: "note" in card ? card.note : null,
        x: card.x,
        y: card.y,
      })
      .select("id")
      .single();
    if (error) throw error;
    ids.push(data.id);
  }
  if (arrows.length) {
    const { error } = await admin.from("board_arrows").insert(
      arrows.map(([from, to]) => ({
        piece_id: pieceId,
        workspace_id: piece.data.workspace_id,
        from_card: ids[from],
        to_card: ids[to],
      })),
    );
    if (error) throw error;
  }
  return ids;
}

/** A piece's board as stored: each card by its text, with its spot and its id, and the arrows between them. */
export async function boardOf(pieceId: string) {
  const admin = adminClient();
  const [cards, arrows, ideas] = await Promise.all([
    admin.from("board_cards").select("id, idea_id, note_id, x, y").eq("piece_id", pieceId),
    admin.from("board_arrows").select("from_card, to_card").eq("piece_id", pieceId),
    admin.from("piece_ideas").select("id, body").eq("piece_id", pieceId),
  ]);
  for (const result of [cards, arrows, ideas]) if (result.error) throw result.error;
  const notes = await admin
    .from("notes")
    .select("id, title")
    .in("id", cards.data!.flatMap((card) => (card.note_id ? [card.note_id] : [])));
  if (notes.error) throw notes.error;

  const titles = new Map<string, string>([
    ...ideas.data!.map((idea): [string, string] => [idea.id, idea.body]),
    ...notes.data.map((note): [string, string] => [note.id, note.title]),
  ]);
  const label = new Map(cards.data!.map((card) => [card.id, titles.get(card.idea_id ?? card.note_id) ?? "?"]));
  return {
    cards: Object.fromEntries(cards.data!.map((card) => [label.get(card.id), { x: card.x, y: card.y }])),
    ids: Object.fromEntries(cards.data!.map((card) => [label.get(card.id), card.id])),
    arrows: arrows.data!.map((arrow) => `${label.get(arrow.from_card)} → ${label.get(arrow.to_card)}`).sort(),
  };
}

/**
 * What is written under a piece's points, as stored: for each paragraph, the
 * idea or note it is under (null once that has left the piece), its sentences
 * in order with every try and the chosen one, and the sentences taken out.
 */
export async function writingOf(pieceId: string) {
  const admin = adminClient();
  const paragraphs = await admin.from("piece_paragraphs").select("id, idea_id, note_id").eq("piece_id", pieceId);
  if (paragraphs.error) throw paragraphs.error;
  const ids = paragraphs.data.map((one) => one.id);
  const [sentences, ideas, notes] = await Promise.all([
    admin.from("paragraph_sentences").select("id, paragraph_id, position, chosen_try").in("paragraph_id", ids),
    admin.from("piece_ideas").select("id, body").eq("piece_id", pieceId),
    admin
      .from("notes")
      .select("id, title")
      .in("id", paragraphs.data.flatMap((one) => (one.note_id ? [one.note_id] : []))),
  ]);
  for (const result of [sentences, ideas, notes]) if (result.error) throw result.error;
  const tries = await admin
    .from("sentence_tries")
    .select("id, sentence_id, body, position")
    .in("sentence_id", sentences.data!.map((one) => one.id))
    .order("position");
  if (tries.error) throw tries.error;

  const titles = new Map<string, string>([
    ...ideas.data!.map((idea): [string, string] => [idea.id, idea.body]),
    ...notes.data!.map((note): [string, string] => [note.id, note.title]),
  ]);
  const sentence = (one: { id: string; chosen_try: string }) => {
    const own = tries.data.filter((t) => t.sentence_id === one.id);
    return { text: own.find((t) => t.id === one.chosen_try)?.body ?? "", tries: own.map((t) => t.body) };
  };
  return paragraphs.data.map((paragraph) => {
    const own = sentences.data!.filter((one) => one.paragraph_id === paragraph.id);
    const placed = own.filter((one) => one.position !== null).sort((a, b) => a.position! - b.position!);
    return {
      under: titles.get(paragraph.idea_id ?? paragraph.note_id ?? "") ?? null,
      sentences: placed.map(sentence),
      taken: own.filter((one) => one.position === null).map(sentence),
    };
  });
}
