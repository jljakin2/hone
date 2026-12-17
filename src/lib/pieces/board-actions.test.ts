import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => fake.client,
}));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { drawArrow, moveCard, placeCard, removeArrow, returnToTray } = await import("./board-actions");

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const ideaId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const noteId = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
const cardA = "1c2d3e4f-5061-4b7c-9d8e-0f1a2b3c4d5e";
const cardB = "2d3e4f50-6172-4c8d-8e9f-1a2b3c4d5e6f";
const arrowId = "3e4f5061-7283-4d9e-9fa0-2b3c4d5e6f70";
const failed = { error: "That didn't save. Try again." };

beforeEach(() => {
  revalidatePath.mockClear();
});

describe("every board action", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(placeCard(pieceId, cardA, { kind: "idea", id: ideaId }, 0, 0)).rejects.toThrow("redirect /sign-in");
    await expect(moveCard(pieceId, cardA, 0, 0)).rejects.toThrow("redirect /sign-in");
    await expect(returnToTray(pieceId, cardA)).rejects.toThrow("redirect /sign-in");
    await expect(drawArrow(pieceId, cardA, cardB)).rejects.toThrow("redirect /sign-in");
    await expect(removeArrow(pieceId, arrowId)).rejects.toThrow("redirect /sign-in");
  });

  it("refuses ids that are not ids and places that are not on the board", async () => {
    fake = fakeSupabase();
    expect(await placeCard("nope", cardA, { kind: "idea", id: ideaId }, 0, 0)).toEqual(failed);
    expect(await placeCard(pieceId, "nope", { kind: "idea", id: ideaId }, 0, 0)).toEqual(failed);
    expect(await placeCard(pieceId, cardA, { kind: "note", id: "nope" }, 0, 0)).toEqual(failed);
    expect(await placeCard(pieceId, cardA, { kind: "idea", id: ideaId }, Number.NaN, 0)).toEqual(failed);
    expect(await moveCard(pieceId, cardA, 0, 1e9)).toEqual(failed);
    expect(await returnToTray(pieceId, "nope")).toEqual(failed);
    expect(await drawArrow(pieceId, cardA, "nope")).toEqual(failed);
    expect(await removeArrow("nope", arrowId)).toEqual(failed);
    expect(fake.calls).toEqual([]);
  });
});

describe("placeCard", () => {
  it("puts an idea on the piece's board at the spot given", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_cards: { data: { id: cardA } },
    });

    expect(await placeCard(pieceId, cardA.toUpperCase(), { kind: "idea", id: ideaId.toUpperCase() }, 120.5, -40)).toEqual({});
    expect(fake.callsTo("board_cards", "insert")[0].args[0]).toEqual({
      id: cardA,
      piece_id: pieceId,
      workspace_id: "w1",
      idea_id: ideaId,
      note_id: null,
      x: 120.5,
      y: -40,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("puts a gathered note on the board", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_cards: { data: { id: cardB } },
    });

    expect(await placeCard(pieceId, cardB, { kind: "note", id: noteId }, 0, 0)).toEqual({});
    expect(fake.callsTo("board_cards", "insert")[0].args[0]).toMatchObject({ idea_id: null, note_id: noteId });
  });

  it("says so when the piece or the card cannot be saved", async () => {
    fake = fakeSupabase({ pieces: { error: new Error("gone") } });
    expect(await placeCard(pieceId, cardA, { kind: "idea", id: ideaId }, 0, 0)).toEqual(failed);

    fake = fakeSupabase({ pieces: { data: { workspace_id: "w1" } }, board_cards: { error: new Error("refused") } });
    expect(await placeCard(pieceId, cardA, { kind: "idea", id: ideaId }, 0, 0)).toEqual(failed);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
  it("takes a card sent again by a retry after it landed as placed, and any other card already there as refused", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_cards: [{ error: { code: "23505" } }, { data: [{ id: cardA }] }],
    });
    expect(await placeCard(pieceId, cardA, { kind: "idea", id: ideaId }, 0, 0)).toEqual({});
    expect(fake.callsTo("board_cards", "eq").map((call) => call.args)).toEqual([
      ["id", cardA],
      ["piece_id", pieceId],
      ["idea_id", ideaId],
    ]);

    revalidatePath.mockClear();
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_cards: [{ error: { code: "23505" } }, { data: [] }],
    });
    expect(await placeCard(pieceId, cardA, { kind: "note", id: noteId }, 0, 0)).toEqual(failed);
    expect(fake.callsTo("board_cards", "eq").map((call) => call.args)).toContainEqual(["note_id", noteId]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("moveCard", () => {
  it("stores the card's new spot", async () => {
    fake = fakeSupabase({ board_cards: { data: [{ id: cardA }] } });

    expect(await moveCard(pieceId, cardA, 300, 200)).toEqual({});
    expect(fake.callsTo("board_cards", "update")[0].args[0]).toEqual({ x: 300, y: 200 });
    expect(fake.callsTo("board_cards", "eq").map((call) => call.args)).toEqual([
      ["id", cardA],
      ["piece_id", pieceId],
    ]);
  });

  it("says so when no card was moved", async () => {
    fake = fakeSupabase({ board_cards: { data: [] } });
    expect(await moveCard(pieceId, cardA, 0, 0)).toEqual(failed);
  });
});

describe("returnToTray", () => {
  it("takes the card off the board", async () => {
    fake = fakeSupabase({ board_cards: { data: null } });

    expect(await returnToTray(pieceId, cardA)).toEqual({});
    expect(fake.callsTo("board_cards", "delete")).toHaveLength(1);
    expect(fake.callsTo("board_cards", "eq").map((call) => call.args)).toEqual([
      ["id", cardA],
      ["piece_id", pieceId],
    ]);
  });

  it("says so when it fails", async () => {
    fake = fakeSupabase({ board_cards: { error: new Error("refused") } });
    expect(await returnToTray(pieceId, cardA)).toEqual(failed);
  });
});

describe("drawArrow", () => {
  it("draws an arrow from one card to another", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_arrows: { data: { id: arrowId } },
    });

    expect(await drawArrow(pieceId, cardA, cardB)).toEqual({ arrowId });
    expect(fake.callsTo("board_arrows", "insert")[0].args[0]).toEqual({
      piece_id: pieceId,
      workspace_id: "w1",
      from_card: cardA,
      to_card: cardB,
    });
  });

  it("refuses an arrow from a card to itself", async () => {
    fake = fakeSupabase();
    expect(await drawArrow(pieceId, cardA, cardA.toUpperCase())).toEqual({ error: "An arrow goes from one card to another." });
    expect(fake.calls).toEqual([]);
  });

  it("says so when the arrow is refused", async () => {
    fake = fakeSupabase({ pieces: { data: { workspace_id: "w1" } }, board_arrows: { error: new Error("refused") } });
    expect(await drawArrow(pieceId, cardA, cardB)).toEqual(failed);

    fake = fakeSupabase({ pieces: { error: new Error("gone") } });
    expect(await drawArrow(pieceId, cardA, cardB)).toEqual(failed);
  });

  it("gives the arrow already there when a retry sends it again after it landed", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_arrows: [{ error: { code: "23505" } }, { data: [{ id: arrowId }] }],
    });
    expect(await drawArrow(pieceId, cardA, cardB)).toEqual({ arrowId });
    expect(fake.callsTo("board_arrows", "eq").map((call) => call.args)).toEqual([
      ["piece_id", pieceId],
      ["from_card", cardA],
      ["to_card", cardB],
    ]);

    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      board_arrows: [{ error: { code: "23505" } }, { data: [] }],
    });
    expect(await drawArrow(pieceId, cardA, cardB)).toEqual(failed);
  });
});

describe("removeArrow", () => {
  it("removes the arrow", async () => {
    fake = fakeSupabase({ board_arrows: { data: null } });

    expect(await removeArrow(pieceId, arrowId)).toEqual({});
    expect(fake.callsTo("board_arrows", "delete")).toHaveLength(1);
    expect(fake.callsTo("board_arrows", "eq").map((call) => call.args)).toEqual([
      ["id", arrowId],
      ["piece_id", pieceId],
    ]);
  });

  it("says so when it fails", async () => {
    fake = fakeSupabase({ board_arrows: { error: new Error("refused") } });
    expect(await removeArrow(pieceId, arrowId)).toEqual(failed);
  });
});
