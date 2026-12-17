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

const { addIdeas, findNotes, gatherNote, removeGatheredNote, removeIdea, reorderIdeas, saveClaim, startPiece, startPieceFromNotes, updateIdea } =
  await import("./actions");

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const ideaId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const noteA = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
const noteB = "1c2d3e4f-5061-4b7c-9d8e-0f1a2b3c4d5e";
const failed = { error: "That didn't save. Try again." };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  revalidatePath.mockClear();
});

describe("every action", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(startPiece({}, form({ id: pieceId, claim: "x" }))).rejects.toThrow("redirect /sign-in");
    await expect(saveClaim(pieceId, "x")).rejects.toThrow("redirect /sign-in");
    await expect(findNotes("x")).rejects.toThrow("redirect /sign-in");
  });
});

describe("startPiece", () => {
  it("starts a piece with the claim on one line and opens it", async () => {
    fake = fakeSupabase({
      workspaces: { data: { id: "w1" } },
      pieces: { data: { id: pieceId } },
    });

    await expect(startPiece({}, form({ id: pieceId.toUpperCase(), claim: " Writing is\nthinking " }))).rejects.toThrow(
      `redirect /pieces/${pieceId}`,
    );
    expect(fake.callsTo("pieces", "insert")[0].args[0]).toEqual({
      id: pieceId,
      workspace_id: "w1",
      claim: "Writing is thinking",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("starts a piece with no claim yet", async () => {
    fake = fakeSupabase({
      workspaces: { data: { id: "w1" } },
      pieces: { data: { id: pieceId } },
    });
    await expect(startPiece({}, form({ id: pieceId }))).rejects.toThrow(`redirect /pieces/${pieceId}`);
    expect(fake.callsTo("pieces", "insert")[0].args[0]).toEqual({
      id: pieceId,
      workspace_id: "w1",
      claim: "",
    });
  });

  it("opens the piece when a retry finds it already made, and says so when the id is not the writer's", async () => {
    fake = fakeSupabase({
      workspaces: { data: { id: "w1" } },
      pieces: [{ error: { code: "23505" } }, { data: [{ id: pieceId }] }],
    });
    await expect(startPiece({}, form({ id: pieceId, claim: "x" }))).rejects.toThrow(`redirect /pieces/${pieceId}`);
    expect(fake.callsTo("pieces", "eq")[0].args).toEqual(["id", pieceId]);

    revalidatePath.mockClear();
    fake = fakeSupabase({
      workspaces: { data: { id: "w1" } },
      pieces: [{ error: { code: "23505" } }, { data: [] }],
    });
    expect(await startPiece({}, form({ id: pieceId, claim: "x" }))).toEqual(failed);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("needs the id the page made", async () => {
    expect(await startPiece({}, form({ claim: "x" }))).toEqual(failed);
    expect(await startPiece({}, form({ id: "nope", claim: "x" }))).toEqual(failed);
  });

  it("refuses a claim that is not text", async () => {
    const data = new FormData();
    data.set("id", pieceId);
    data.set("claim", new Blob(["x"]));
    expect(await startPiece({}, data)).toEqual(failed);
  });

  it("keeps the claim under 500 characters, and says when saving fails", async () => {
    expect(await startPiece({}, form({ id: pieceId, claim: "a".repeat(501) }))).toEqual({
      error: "Keep the claim under 500 characters.",
    });

    fake = fakeSupabase({
      workspaces: { data: { id: "w1" } },
      pieces: { error: { code: "500" } },
    });
    expect(await startPiece({}, form({ id: pieceId, claim: "x" }))).toEqual(failed);
  });
});

describe("startPieceFromNotes", () => {
  it("starts a piece with no claim and the two notes gathered, in one go", async () => {
    fake = fakeSupabase({ start_piece_from_notes: { data: pieceId } });

    await expect(startPieceFromNotes([noteA, noteB.toUpperCase()])).rejects.toThrow(`redirect /pieces/${pieceId}`);
    expect(fake.callsTo("start_piece_from_notes", "rpc")[0].args[0]).toEqual({
      note_ids: [noteA, noteB],
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("needs exactly two different notes", async () => {
    fake = fakeSupabase();
    for (const ids of [[noteA], [noteA, noteA], [noteA, noteB, pieceId], [noteA, "nope"]]) {
      expect(await startPieceFromNotes(ids)).toEqual({
        error: "Pick two notes.",
      });
    }
    expect(fake.calls).toEqual([]);
  });

  it("says when the piece is not started", async () => {
    fake = fakeSupabase({
      start_piece_from_notes: { error: { code: "P0002" } },
    });
    expect(await startPieceFromNotes([noteA, noteB])).toEqual(failed);
  });
});

describe("saveClaim", () => {
  it("saves the claim on one line", async () => {
    fake = fakeSupabase({ pieces: { data: [{ id: pieceId }] } });
    expect(await saveClaim(pieceId, "A sharper\r\nguess ")).toEqual({});
    expect(fake.callsTo("pieces", "update")[0].args[0]).toMatchObject({
      claim: "A sharper guess",
    });
    expect(fake.callsTo("pieces", "eq")[0].args).toEqual(["id", pieceId]);
  });

  it("refuses a long claim or a bad id, and says when nothing was saved", async () => {
    expect(await saveClaim(pieceId, "a".repeat(501))).toEqual({
      error: "Keep the claim under 500 characters.",
    });
    expect(await saveClaim("nope", "x")).toEqual(failed);

    fake = fakeSupabase({ pieces: { data: [] } });
    expect(await saveClaim(pieceId, "x")).toEqual(failed);
  });
});

describe("addIdeas", () => {
  const otherId = "b1c2d3e4-0000-4000-8000-000000000002";

  it("adds the ideas, with the ids the page made, after the last one, in the order given, in one go", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      piece_ideas: [{ data: [{ position: 4 }] }, { data: null }],
    });

    expect(
      await addIdeas(pieceId, [
        { id: ideaId.toUpperCase(), body: " Paper\nfirst " },
        { id: otherId, body: "Rewrite less" },
      ]),
    ).toEqual({});
    const [insert] = fake.callsTo("piece_ideas", "insert");
    expect(insert.args).toEqual([
      [
        { id: ideaId, piece_id: pieceId, workspace_id: "w1", body: "Paper first", position: 5 },
        { id: otherId, piece_id: pieceId, workspace_id: "w1", body: "Rewrite less", position: 6 },
      ],
    ]);
  });

  it("takes ideas sent again by a retry after they landed as saved, and kept once", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      piece_ideas: [
        { data: [{ position: 6 }] },
        { error: { code: "23505" } },
        {
          data: [
            { id: ideaId, piece_id: pieceId, body: "Paper first" },
            { id: otherId, piece_id: pieceId, body: "Rewrite less" },
          ],
        },
      ],
    });
    expect(
      await addIdeas(pieceId, [
        { id: ideaId, body: "Paper first" },
        { id: otherId, body: "Rewrite less" },
      ]),
    ).toEqual({});
    expect(fake.callsTo("piece_ideas", "in")[0].args).toEqual(["id", [ideaId, otherId]]);
  });

  it("gives an idea that landed before its new words when it is sent again changed", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      piece_ideas: [
        { data: [] },
        { error: { code: "23505" } },
        { data: [{ id: ideaId, piece_id: pieceId, body: "Paper frist" }] },
        { data: null },
      ],
    });
    expect(await addIdeas(pieceId, [{ id: ideaId, body: "Paper first" }])).toEqual({});
    expect(fake.callsTo("piece_ideas", "update")[0].args).toEqual([{ body: "Paper first" }]);
  });

  it("says so when an id is already an idea in another piece or one the writer cannot see, and stores nothing", async () => {
    for (const taken of [[{ id: ideaId, piece_id: noteA, body: "Paper first" }], []]) {
      fake = fakeSupabase({
        pieces: { data: { workspace_id: "w1" } },
        piece_ideas: [{ data: [] }, { error: { code: "23505" } }, { data: taken }],
      });
      expect(await addIdeas(pieceId, [{ id: ideaId, body: "Paper first" }])).toEqual(failed);
      expect(revalidatePath).not.toHaveBeenCalled();
    }
  });

  it("starts the list at 0", async () => {
    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      piece_ideas: [{ data: [] }, { data: null }],
    });
    await addIdeas(pieceId, [{ id: ideaId, body: "x" }]);
    expect(fake.callsTo("piece_ideas", "insert")[0].args[0]).toMatchObject([{ position: 0 }]);
  });

  it("asks for words, keeps each idea short and says when saving fails", async () => {
    expect(await addIdeas(pieceId, [{ id: ideaId, body: "x" }, { id: otherId, body: " " }])).toEqual({
      error: "Write the idea first.",
    });
    expect(await addIdeas(pieceId, [{ id: ideaId, body: "a".repeat(501) }])).toEqual({
      error: "Keep an idea under 500 characters.",
    });
    expect(await addIdeas(pieceId, [])).toEqual(failed);
    expect(await addIdeas(pieceId, Array.from({ length: 101 }, () => ({ id: ideaId, body: "x" })))).toEqual(failed);
    expect(await addIdeas(pieceId, "x" as unknown as { id: string; body: string }[])).toEqual(failed);
    expect(await addIdeas(pieceId, [{ id: "nope", body: "x" }])).toEqual(failed);
    expect(await addIdeas("nope", [{ id: ideaId, body: "x" }])).toEqual(failed);

    fake = fakeSupabase({ pieces: { error: { code: "PGRST116" } } });
    expect(await addIdeas(pieceId, [{ id: ideaId, body: "x" }])).toEqual(failed);

    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      piece_ideas: { error: { code: "500" } },
    });
    expect(await addIdeas(pieceId, [{ id: ideaId, body: "x" }])).toEqual(failed);

    fake = fakeSupabase({
      pieces: { data: { workspace_id: "w1" } },
      piece_ideas: [{ data: [] }, { error: { code: "500" } }],
    });
    expect(await addIdeas(pieceId, [{ id: ideaId, body: "x" }])).toEqual(failed);
  });
});

describe("updateIdea and removeIdea", () => {
  it("change only an idea of this piece", async () => {
    fake = fakeSupabase({ piece_ideas: { data: [{ id: ideaId }] } });
    expect(await updateIdea(pieceId, ideaId, "Paper first")).toEqual({});
    expect(fake.callsTo("piece_ideas", "update")[0].args[0]).toEqual({
      body: "Paper first",
    });
    expect(fake.callsTo("piece_ideas", "eq").map((call) => call.args)).toEqual([
      ["id", ideaId],
      ["piece_id", pieceId],
    ]);

    fake = fakeSupabase({ piece_ideas: {} });
    expect(await removeIdea(pieceId, ideaId)).toEqual({});
    expect(fake.callsTo("piece_ideas", "delete")).toHaveLength(1);
  });

  it("say when nothing was saved", async () => {
    expect(await updateIdea(pieceId, ideaId, "")).toEqual({
      error: "Write the idea first.",
    });
    expect(await updateIdea(pieceId, "nope", "x")).toEqual(failed);
    expect(await removeIdea("nope", ideaId)).toEqual(failed);

    fake = fakeSupabase({ piece_ideas: { data: [] } });
    expect(await updateIdea(pieceId, ideaId, "x")).toEqual(failed);
    fake = fakeSupabase({ piece_ideas: { error: { code: "500" } } });
    expect(await removeIdea(pieceId, ideaId)).toEqual(failed);
  });
});

describe("reorderIdeas", () => {
  it("stores the order given in one go", async () => {
    fake = fakeSupabase({ reorder_piece_ideas: {} });
    expect(await reorderIdeas(pieceId, [noteB, noteA])).toEqual({});
    expect(fake.callsTo("reorder_piece_ideas", "rpc")[0].args[0]).toEqual({
      piece: pieceId,
      idea_ids: [noteB, noteA],
    });
  });

  it("says when an id is bad or the order is refused", async () => {
    expect(await reorderIdeas(pieceId, ["nope"])).toEqual(failed);
    fake = fakeSupabase({ reorder_piece_ideas: { error: { code: "22023" } } });
    expect(await reorderIdeas(pieceId, [noteA])).toEqual(failed);
  });
});

describe("findNotes", () => {
  it("searches the writer's note titles for what was typed", async () => {
    fake = fakeSupabase({
      notes: {
        data: [
          { id: noteA, title: "100% paper", kind: "story" },
          { id: noteB, title: "100% screens", kind: "rant" },
        ],
      },
    });
    expect(await findNotes(" 100% ")).toEqual({
      notes: [
        { id: noteA, title: "100% paper", kind: "story" },
        { id: noteB, title: "100% screens", kind: null },
      ],      leftOut: false,
    });
    expect(fake.callsTo("notes", "ilike")[0].args).toEqual(["title", "%100\\%%"]);
  });

  it("takes out the notes to leave out before keeping eight, and says when it took any out", async () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({
      id: `${i}0000000-0000-4000-8000-000000000000`,
      title: `Note ${i}`,
      kind: "idea",
    }));
    fake = fakeSupabase({ notes: { data: rows } });
    const found = await findNotes("note", [rows[0].id.toUpperCase(), rows[0].id, "nope"]);
    expect(fake.callsTo("notes", "limit")[0].args).toEqual([9]);
    expect(found.notes.map((note) => note.title)).toEqual(rows.slice(1).map((row) => row.title));
    expect(found.leftOut).toBe(true);

    fake = fakeSupabase({ notes: { data: rows.slice(1, 3) } });
    expect((await findNotes("note", [rows[0].id])).leftOut).toBe(false);
  });

  it("finds nothing for nothing typed, and passes on an error", async () => {
    fake = fakeSupabase({ notes: { data: [] } });
    expect(await findNotes("  ")).toEqual({ notes: [], leftOut: false });
    expect(fake.calls).toEqual([]);

    fake = fakeSupabase({ notes: { error: new Error("down") } });
    await expect(findNotes("x")).rejects.toThrow("down");
  });
});

describe("gatherNote", () => {
  it("adds the note in the piece's workspace, keeping it once however often it is added", async () => {
    fake = fakeSupabase({ pieces: { data: { workspace_id: "w1" } }, piece_notes: {} });
    expect(await gatherNote(pieceId, noteA.toUpperCase())).toEqual({});
    const [upsert] = fake.callsTo("piece_notes", "upsert");
    expect(upsert.args).toEqual([
      { piece_id: pieceId, note_id: noteA, workspace_id: "w1" },
      { onConflict: "piece_id,note_id", ignoreDuplicates: true },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("refuses ids that are not ids, a piece it cannot read, and a refused save", async () => {
    expect(await gatherNote("nope", noteA)).toEqual(failed);
    expect(await gatherNote(pieceId, "nope")).toEqual(failed);
    fake = fakeSupabase({ pieces: { error: { code: "PGRST116" } } });
    expect(await gatherNote(pieceId, noteA)).toEqual(failed);
    fake = fakeSupabase({ pieces: { data: { workspace_id: "w1" } }, piece_notes: { error: { code: "23503" } } });
    expect(await gatherNote(pieceId, noteA)).toEqual(failed);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("removeGatheredNote", () => {
  it("takes the note out of the piece only", async () => {
    fake = fakeSupabase({ piece_notes: {} });
    expect(await removeGatheredNote(pieceId, noteB)).toEqual({});
    expect(fake.callsTo("piece_notes", "eq").map((call) => call.args)).toEqual([
      ["piece_id", pieceId],
      ["note_id", noteB],
    ]);
    expect(fake.callsTo("piece_notes", "delete")).toHaveLength(1);
    expect(fake.callsTo("notes")).toEqual([]);
  });

  it("refuses ids that are not ids and a refused delete", async () => {
    expect(await removeGatheredNote(pieceId, "nope")).toEqual(failed);
    fake = fakeSupabase({ piece_notes: { error: { code: "42501" } } });
    expect(await removeGatheredNote(pieceId, noteA)).toEqual(failed);
  });
});
