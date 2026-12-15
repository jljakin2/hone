import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { getBoard, getPiece, getPieceClaim, listNotesUnderTags, listPieces, listTagCounts } from "./queries";

describe("listPieces", () => {
  it("lists the pieces with their counts, the last changed first", async () => {
    const fake = fakeSupabase({
      pieces: {
        data: [
          { id: "p1", claim: "Writing is thinking", updated_at: "2026-12-15T00:00:00Z", ideas: [{ count: 3 }], notes: [{ count: 2 }] },
          { id: "p2", claim: "", updated_at: "2026-12-14T00:00:00Z", ideas: [], notes: [] },
        ],
      },
    });

    expect(await listPieces(fake.client)).toEqual([
      { id: "p1", claim: "Writing is thinking", updatedAt: "2026-12-15T00:00:00Z", ideaCount: 3, noteCount: 2 },
      { id: "p2", claim: "", updatedAt: "2026-12-14T00:00:00Z", ideaCount: 0, noteCount: 0 },
    ]);
    expect(fake.callsTo("pieces", "order")[0].args).toEqual(["updated_at", { ascending: false }]);
  });

  it("passes on an error", async () => {
    const fake = fakeSupabase({ pieces: { error: new Error("down") } });
    await expect(listPieces(fake.client)).rejects.toThrow("down");
  });
});

describe("getPiece", () => {
  it("puts the ideas in the writer's order and the gathered notes in the order gathered", async () => {
    const fake = fakeSupabase({
      pieces: {
        data: {
          id: "p1",
          claim: "Writing is thinking",
          ideas: [
            { id: "i2", body: "Second", position: 1, created_at: "2026-12-15T00:00:00Z" },
            { id: "i1", body: "First", position: 0, created_at: "2026-12-15T00:00:01Z" },
            { id: "i3", body: "Same place, later", position: 1, created_at: "2026-12-15T00:00:02Z" },
          ],
          notes: [
            { created_at: "2026-12-15T00:00:00Z", note: { id: "n2", title: "Paper", kind: "story" } },
            { created_at: "2026-12-15T00:00:00Z", note: { id: "n1", title: "A claim", kind: "rant" } },
            { created_at: "2026-12-14T00:00:00Z", note: null },
          ],
        },
      },
    });

    expect(await getPiece(fake.client, "p1")).toEqual({
      id: "p1",
      claim: "Writing is thinking",
      ideas: [
        { id: "i1", body: "First" },
        { id: "i2", body: "Second" },
        { id: "i3", body: "Same place, later" },
      ],
      notes: [
        { id: "n1", title: "A claim", kind: null },
        { id: "n2", title: "Paper", kind: "story" },
      ],
    });
  });

  it("is null for a piece the writer cannot see, and passes on an error", async () => {
    expect(await getPiece(fakeSupabase({ pieces: { data: null } }).client, "p1")).toBeNull();
    await expect(getPiece(fakeSupabase({ pieces: { error: new Error("down") } }).client, "p1")).rejects.toThrow("down");
  });
});

describe("getPieceClaim", () => {
  it("reads just the claim", async () => {
    const fake = fakeSupabase({ pieces: { data: { id: "p1", claim: "x" } } });
    expect(await getPieceClaim(fake.client, "p1")).toEqual({ id: "p1", claim: "x" });
    expect(fake.callsTo("pieces", "select")[0].args).toEqual(["id, claim"]);
    await expect(getPieceClaim(fakeSupabase({ pieces: { error: new Error("down") } }).client, "p1")).rejects.toThrow("down");
  });
});

describe("listTagCounts", () => {
  it("lists the writer's tags by name with how many notes are under each", async () => {
    const fake = fakeSupabase({
      tags: {
        data: [
          { id: "t1", name: "craft", notes: [{ count: 3 }] },
          { id: "t2", name: "unused", notes: [] },
        ],
      },
    });
    expect(await listTagCounts(fake.client)).toEqual([
      { id: "t1", name: "craft", noteCount: 3 },
      { id: "t2", name: "unused", noteCount: 0 },
    ]);
    expect(fake.callsTo("tags", "order")[0].args).toEqual(["name"]);
  });

  it("passes on an error", async () => {
    const fake = fakeSupabase({ tags: { error: new Error("down") } });
    await expect(listTagCounts(fake.client)).rejects.toThrow("down");
  });
});

describe("listNotesUnderTags", () => {
  it("lists nothing until a tag is ticked", async () => {
    const fake = fakeSupabase();
    expect(await listNotesUnderTags(fake.client, [])).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it("lists every note under any of the tags, by title", async () => {
    const fake = fakeSupabase({
      notes: {
        data: [
          { id: "n1", title: "Paper", kind: "story", tagged: [{ tag_id: "t1" }] },
          { id: "n2", title: "Writing", kind: "rant", tagged: [{ tag_id: "t1" }, { tag_id: "t2" }] },
        ],
      },
    });
    expect(await listNotesUnderTags(fake.client, ["t1", "t2"])).toEqual([
      { id: "n1", title: "Paper", kind: "story" },
      { id: "n2", title: "Writing", kind: null },
    ]);
    expect(fake.callsTo("notes", "in")[0].args).toEqual(["tagged.tag_id", ["t1", "t2"]]);
    expect(fake.callsTo("notes", "order")[0].args).toEqual(["title"]);
  });

  it("passes on an error", async () => {
    const fake = fakeSupabase({ notes: { error: new Error("down") } });
    await expect(listNotesUnderTags(fake.client, ["t1"])).rejects.toThrow("down");
  });
});

describe("getBoard", () => {
  it("reads the piece's cards with their spots and its arrows, the oldest first", async () => {
    const fake = fakeSupabase({
      board_cards: {
        data: [
          { id: "c1", idea_id: "i1", note_id: null, x: 10, y: 20 },
          { id: "c2", idea_id: null, note_id: "n1", x: -5.5, y: 0 },
        ],
      },
      board_arrows: { data: [{ id: "a1", from_card: "c1", to_card: "c2" }] },
    });

    expect(await getBoard(fake.client, "p1")).toEqual({
      cards: [
        { id: "c1", ideaId: "i1", noteId: null, x: 10, y: 20 },
        { id: "c2", ideaId: null, noteId: "n1", x: -5.5, y: 0 },
      ],
      arrows: [{ id: "a1", from: "c1", to: "c2" }],
    });
    expect(fake.callsTo("board_cards", "eq")[0].args).toEqual(["piece_id", "p1"]);
    expect(fake.callsTo("board_arrows", "eq")[0].args).toEqual(["piece_id", "p1"]);
    expect(fake.callsTo("board_arrows", "order")[0].args).toEqual(["created_at"]);
  });

  it("passes on an error", async () => {
    let fake = fakeSupabase({ board_cards: { error: new Error("down") } });
    await expect(getBoard(fake.client, "p1")).rejects.toThrow("down");
    fake = fakeSupabase({ board_cards: { data: [] }, board_arrows: { error: new Error("down") } });
    await expect(getBoard(fake.client, "p1")).rejects.toThrow("down");
  });
});
