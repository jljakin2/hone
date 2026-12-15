import {
  adminClient,
  anonClient,
  createAccount,
  deleteAccount,
  expect,
  signInAs,
  test,
  type Account,
} from "./support/accounts";
import { seedNotes, workspaceIdOf } from "./support/notes";

test.describe("pieces row-level security", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let firstWorkspaceId: string;
  let secondWorkspaceId: string;
  let pieceId: string;
  let ideaId: string;
  let firstNotes: string[];
  let secondNotes: string[];

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    firstWorkspaceId = await workspaceIdOf(first.id);
    secondWorkspaceId = await workspaceIdOf(second.id);
    firstNotes = await seedNotes(first.id, [
      { title: "First A", kind: "idea" },
      { title: "First B", kind: "idea" },
    ]);
    secondNotes = await seedNotes(second.id, [{ title: "Second A", kind: "idea" }]);

    // The first account starts its piece through the API, as the app does.
    const client = anonClient();
    await signInAs(client, first);
    const piece = await client
      .from("pieces")
      .insert({ workspace_id: firstWorkspaceId, claim: "Private claim" })
      .select("id")
      .single();
    if (piece.error) throw piece.error;
    pieceId = piece.data.id;

    const idea = await client
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, body: "Private idea", position: 0 })
      .select("id")
      .single();
    if (idea.error) throw idea.error;
    ideaId = idea.data.id;

    const gathered = await client
      .from("piece_notes")
      .insert({ piece_id: pieceId, note_id: firstNotes[0], workspace_id: firstWorkspaceId });
    if (gathered.error) throw gathered.error;
  });

  test.afterAll(async () => {
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!firstWorkspaceId) return;
    const admin = adminClient();
    for (const table of ["pieces", "piece_ideas", "piece_notes", "board_cards", "board_arrows"]) {
      const { count } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .in("workspace_id", [firstWorkspaceId, secondWorkspaceId]);
      expect(count, table).toBe(0);
    }
  });

  test("a second account cannot read, start, change or remove the first account's pieces", async () => {
    const client = anonClient();
    await signInAs(client, second);

    for (const table of ["pieces", "piece_ideas", "piece_notes"]) {
      const read = await client.from(table).select("*");
      expect(read.data, table).toEqual([]);
    }

    const start = await client.from("pieces").insert({ workspace_id: firstWorkspaceId, claim: "Planted" });
    expect(start.error).not.toBeNull();
    const claim = await client.from("pieces").update({ claim: "Changed" }).eq("id", pieceId).select();
    expect(claim.data ?? []).toEqual([]);

    const addIdea = await client
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, body: "Planted", position: 1 });
    expect(addIdea.error).not.toBeNull();
    const editIdea = await client.from("piece_ideas").update({ body: "Changed" }).eq("id", ideaId).select();
    expect(editIdea.data ?? []).toEqual([]);
    const removeIdea = await client.from("piece_ideas").delete().eq("id", ideaId).select();
    expect(removeIdea.data ?? []).toEqual([]);

    const gather = await client
      .from("piece_notes")
      .insert({ piece_id: pieceId, note_id: firstNotes[1], workspace_id: firstWorkspaceId });
    expect(gather.error).not.toBeNull();

    const admin = adminClient();
    const piece = await admin.from("pieces").select("claim").eq("id", pieceId).single();
    expect(piece.data?.claim).toBe("Private claim");
    const ideas = await admin.from("piece_ideas").select("body").eq("piece_id", pieceId);
    expect(ideas.data).toEqual([{ body: "Private idea" }]);
    const notes = await admin.from("piece_notes").select("note_id").eq("piece_id", pieceId);
    expect(notes.data).toEqual([{ note_id: firstNotes[0] }]);
  });

  test("a gathered note and an idea stay in the piece's workspace", async () => {
    const client = anonClient();
    await signInAs(client, second);
    // The second account's own piece cannot gather the first account's note.
    const own = await client
      .from("pieces")
      .insert({ workspace_id: secondWorkspaceId })
      .select("id")
      .single();
    expect(own.error).toBeNull();
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const cross = await client.from("piece_notes").insert({ piece_id: own.data!.id, note_id: firstNotes[0], workspace_id });
      expect(cross.error).not.toBeNull();
    }

    // Even with the secret key, rows cannot reach into another workspace.
    const admin = adminClient();
    const note = await admin
      .from("piece_notes")
      .insert({ piece_id: pieceId, note_id: secondNotes[0], workspace_id: firstWorkspaceId });
    expect(note.error?.code).toBe("23503");
    const idea = await admin
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: secondWorkspaceId, body: "Elsewhere", position: 1 });
    expect(idea.error?.code).toBe("23503");
  });

  test("a member changes a piece's claim, never who started it or where it lives", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const moved = await client.from("pieces").update({ workspace_id: secondWorkspaceId }).eq("id", pieceId);
    expect(moved.error).not.toBeNull();
    const owner = await client.from("pieces").update({ created_by: second.id }).eq("id", pieceId);
    expect(owner.error).not.toBeNull();
    const ideaMoved = await client.from("piece_ideas").update({ piece_id: pieceId, workspace_id: secondWorkspaceId }).eq("id", ideaId);
    expect(ideaMoved.error).not.toBeNull();
  });

  test("the piece functions reach only the caller's own notes and ideas", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const start = await client.rpc("start_piece_from_notes", { note_ids: firstNotes });
    expect(start.error).not.toBeNull();
    const mixed = await client.rpc("start_piece_from_notes", { note_ids: [secondNotes[0], firstNotes[0]] });
    expect(mixed.error).not.toBeNull();
    const reorder = await client.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids: [ideaId] });
    expect(reorder.error).not.toBeNull();

    const signedOut = await anonClient().rpc("start_piece_from_notes", { note_ids: firstNotes });
    expect(signedOut.error).not.toBeNull();

    const admin = adminClient();
    const { count } = await admin
      .from("pieces")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", firstWorkspaceId);
    expect(count).toBe(1);
  });

  test("ideas are reordered whole or not at all, and changing one moves the piece up", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const admin = adminClient();
    const before = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();

    const second = await client
      .from("piece_ideas")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, body: "Second idea", position: 1 })
      .select("id")
      .single();
    expect(second.error).toBeNull();
    const after = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    expect(after.data!.updated_at > before.data!.updated_at).toBe(true);

    // A list missing an idea, or with one twice, is refused.
    for (const idea_ids of [[ideaId], [ideaId, ideaId], [second.data!.id, ideaId, ideaId]]) {
      const partial = await client.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids });
      expect(partial.error).not.toBeNull();
    }
    const whole = await client.rpc("reorder_piece_ideas", { piece: pieceId, idea_ids: [second.data!.id, ideaId] });
    expect(whole.error).toBeNull();
    const order = await admin.from("piece_ideas").select("body").eq("piece_id", pieceId).order("position");
    expect(order.data).toEqual([{ body: "Second idea" }, { body: "Private idea" }]);

    await admin.from("piece_ideas").delete().eq("id", second.data!.id);
  });

  test("a second account cannot gather into or take notes out of the first account's piece", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const removed = await client.from("piece_notes").delete().eq("piece_id", pieceId).select();
    expect(removed.data ?? []).toEqual([]);
    const ignored = await client
      .from("piece_notes")
      .upsert(
        { piece_id: pieceId, note_id: firstNotes[1], workspace_id: firstWorkspaceId },
        { onConflict: "piece_id,note_id", ignoreDuplicates: true },
      );
    expect(ignored.error).not.toBeNull();

    const notes = await adminClient().from("piece_notes").select("note_id").eq("piece_id", pieceId);
    expect(notes.data).toEqual([{ note_id: firstNotes[0] }]);
  });

  test("a member gathers a note once however often it is added, and can take it out again", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const admin = adminClient();
    const before = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();

    const row = { piece_id: pieceId, note_id: firstNotes[1], workspace_id: firstWorkspaceId };
    for (let i = 0; i < 2; i++) {
      const gathered = await client.from("piece_notes").upsert(row, { onConflict: "piece_id,note_id", ignoreDuplicates: true });
      expect(gathered.error).toBeNull();
    }
    const twice = await admin.from("piece_notes").select("note_id").eq("piece_id", pieceId).eq("note_id", firstNotes[1]);
    expect(twice.data).toHaveLength(1);
    // Gathering changes the piece, so it moves up the list.
    const after = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    expect(after.data!.updated_at > before.data!.updated_at).toBe(true);

    for (let i = 0; i < 2; i++) {
      const removed = await client.from("piece_notes").delete().eq("piece_id", pieceId).eq("note_id", firstNotes[1]);
      expect(removed.error).toBeNull();
    }
    const notes = await admin.from("piece_notes").select("note_id").eq("piece_id", pieceId);
    expect(notes.data).toEqual([{ note_id: firstNotes[0] }]);
    // The note itself stays.
    const note = await admin.from("notes").select("id").eq("id", firstNotes[1]);
    expect(note.data).toHaveLength(1);
  });

  test("a signed-out visitor reads no pieces", async () => {
    for (const table of ["pieces", "piece_ideas", "piece_notes", "board_cards", "board_arrows"]) {
      const { data } = await anonClient().from(table).select("*");
      expect(data ?? [], table).toEqual([]);
    }
  });

  test("deleting a note takes it out of the piece, and deleting a piece takes its ideas", async () => {
    const admin = adminClient();
    const [lone] = await seedNotes(first.id, [{ title: "Goes away", kind: "idea" }]);
    const piece = await admin
      .from("pieces")
      .insert({ workspace_id: firstWorkspaceId, created_by: first.id })
      .select("id")
      .single();
    if (piece.error) throw piece.error;
    await admin.from("piece_notes").insert({ piece_id: piece.data.id, note_id: lone, workspace_id: firstWorkspaceId });
    await admin
      .from("piece_ideas")
      .insert({ piece_id: piece.data.id, workspace_id: firstWorkspaceId, body: "Goes too", position: 0 });

    const before = await admin.from("pieces").select("updated_at").eq("id", piece.data.id).single();
    await admin.from("notes").delete().eq("id", lone);
    // The writer did not work on the piece, so it keeps its place in the list.
    const after = await admin.from("pieces").select("updated_at").eq("id", piece.data.id).single();
    expect(after.data!.updated_at).toBe(before.data!.updated_at);
    const gathered = await admin
      .from("piece_notes")
      .select("*", { count: "exact", head: true })
      .eq("piece_id", piece.data.id);
    expect(gathered.count).toBe(0);

    await admin.from("pieces").delete().eq("id", piece.data.id);
    const ideas = await admin
      .from("piece_ideas")
      .select("*", { count: "exact", head: true })
      .eq("piece_id", piece.data.id);
    expect(ideas.count).toBe(0);
  });

  // The board: firstCards are the first account's idea and gathered note, placed.
  let firstCards: string[] = [];

  test("a member places the piece's own idea and note on the board, moves a card and draws an arrow", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const admin = adminClient();
    const before = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();

    const placed = await client
      .from("board_cards")
      .insert([
        { piece_id: pieceId, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 },
        { piece_id: pieceId, workspace_id: firstWorkspaceId, note_id: firstNotes[0], x: 300, y: 0 },
      ])
      .select("id");
    expect(placed.error).toBeNull();
    firstCards = placed.data!.map((card) => card.id);
    // Placing changes the piece, so it moves up the list.
    const after = await admin.from("pieces").select("updated_at").eq("id", pieceId).single();
    expect(after.data!.updated_at > before.data!.updated_at).toBe(true);

    const moved = await client.from("board_cards").update({ x: 40, y: 80 }).eq("id", firstCards[0]).select("x, y");
    expect(moved.data).toEqual([{ x: 40, y: 80 }]);
    // A card's spot changes; what it is does not.
    const swapped = await client.from("board_cards").update({ idea_id: null, note_id: firstNotes[0] }).eq("id", firstCards[0]);
    expect(swapped.error).not.toBeNull();

    const arrow = await client
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: firstCards[1] })
      .select("id");
    expect(arrow.error).toBeNull();
    // One arrow each way at most, and never from a card to itself.
    const twice = await client
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: firstCards[1] });
    expect(twice.error).not.toBeNull();
    const itself = await client
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: firstCards[0] });
    expect(itself.error).not.toBeNull();

    // Only a note gathered for the piece can be a card, and each only once.
    const ungathered = await client
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, note_id: firstNotes[1], x: 0, y: 0 });
    expect(ungathered.error).not.toBeNull();
    const again = await client
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(again.error).not.toBeNull();
  });

  test("a card and an arrow stay in their own piece", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const other = await client
      .from("pieces")
      .insert({ workspace_id: firstWorkspaceId, claim: "Another piece" })
      .select("id")
      .single();
    if (other.error) throw other.error;

    // The first piece's idea cannot be a card on another piece's board.
    const borrowed = await client
      .from("board_cards")
      .insert({ piece_id: other.data.id, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(borrowed.error).not.toBeNull();

    const idea = await client
      .from("piece_ideas")
      .insert({ piece_id: other.data.id, workspace_id: firstWorkspaceId, body: "Elsewhere", position: 0 })
      .select("id")
      .single();
    const card = await client
      .from("board_cards")
      .insert({ piece_id: other.data.id, workspace_id: firstWorkspaceId, idea_id: idea.data!.id, x: 0, y: 0 })
      .select("id")
      .single();
    expect(card.error).toBeNull();
    // No arrow joins cards on two boards.
    for (const piece of [pieceId, other.data.id]) {
      const across = await client
        .from("board_arrows")
        .insert({ piece_id: piece, workspace_id: firstWorkspaceId, from_card: firstCards[0], to_card: card.data!.id });
      expect(across.error, piece).not.toBeNull();
    }

    await adminClient().from("pieces").delete().eq("id", other.data.id);
  });

  test("a second account cannot read, place, move or remove the first account's cards and arrows", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const admin = adminClient();

    for (const table of ["board_cards", "board_arrows"]) {
      const read = await client.from(table).select("*").eq("piece_id", pieceId);
      expect(read.data ?? [], table).toEqual([]);
    }
    const moved = await client.from("board_cards").update({ x: 999 }).eq("id", firstCards[0]).select();
    expect(moved.data ?? []).toEqual([]);
    const removedCards = await client.from("board_cards").delete().eq("piece_id", pieceId).select();
    expect(removedCards.data ?? []).toEqual([]);
    const removedArrows = await client.from("board_arrows").delete().eq("piece_id", pieceId).select();
    expect(removedArrows.data ?? []).toEqual([]);

    // Not on the first account's board, and not on a board in the second account's own workspace.
    const intoFirst = await client
      .from("board_arrows")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, from_card: firstCards[1], to_card: firstCards[0] });
    expect(intoFirst.error).not.toBeNull();
    const ownPiece = await client
      .from("pieces")
      .insert({ workspace_id: secondWorkspaceId, claim: "Mine" })
      .select("id")
      .single();
    if (ownPiece.error) throw ownPiece.error;
    const stolen = await client
      .from("board_cards")
      .insert({ piece_id: ownPiece.data.id, workspace_id: secondWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(stolen.error).not.toBeNull();
    const intoTheirs = await client
      .from("board_cards")
      .insert({ piece_id: pieceId, workspace_id: firstWorkspaceId, idea_id: ideaId, x: 0, y: 0 });
    expect(intoTheirs.error).not.toBeNull();

    const cards = await admin.from("board_cards").select("x, y").eq("id", firstCards[0]).single();
    expect(cards.data).toEqual({ x: 40, y: 80 });
    const arrows = await admin.from("board_arrows").select("id").eq("piece_id", pieceId);
    expect(arrows.data).toHaveLength(1);
    await admin.from("pieces").delete().eq("id", ownPiece.data.id);
  });

  test("a card back in the tray takes its arrows, and taking a note out of the piece takes its card", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const admin = adminClient();

    const tray = await client.from("board_cards").delete().eq("id", firstCards[0]);
    expect(tray.error).toBeNull();
    const arrows = await admin.from("board_arrows").select("*", { count: "exact", head: true }).eq("piece_id", pieceId);
    expect(arrows.count).toBe(0);

    const out = await client.from("piece_notes").delete().eq("piece_id", pieceId).eq("note_id", firstNotes[0]);
    expect(out.error).toBeNull();
    const cards = await admin.from("board_cards").select("*", { count: "exact", head: true }).eq("piece_id", pieceId);
    expect(cards.count).toBe(0);
  });
});
