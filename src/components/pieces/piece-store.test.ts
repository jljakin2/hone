import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearScopes, openScope, type SaveResult } from "@/lib/kept-store";
import type { KeptClaim, KeptIdeas, KeptParagraph } from "@/lib/pieces/kept";

const keepClaim = vi.fn<(writer: string, id: string, value: KeptClaim) => Promise<SaveResult<KeptClaim>>>();
const keepIdeas = vi.fn<(writer: string, id: string, value: KeptIdeas) => Promise<SaveResult<KeptIdeas>>>();
const keepParagraph = vi.fn<(writer: string, id: string, value: KeptParagraph) => Promise<SaveResult<KeptParagraph>>>();
vi.mock("@/lib/pieces/kept-actions", () => ({
  keepClaim: (writer: string, id: string, value: KeptClaim) => keepClaim(writer, id, value),
  keepIdeas: (writer: string, id: string, value: KeptIdeas) => keepIdeas(writer, id, value),
  keepParagraph: (writer: string, id: string, value: KeptParagraph) => keepParagraph(writer, id, value),
  keepBrainDump: async () => ({}),
}));

const { claimStore, ideasStore, paragraphStore, sendKeptPieces } = await import("./piece-store");

const piece = "11111111-1111-4111-8111-111111111111";
const tooLong = "Keep the claim under 200 characters.";
const claim: KeptClaim = { claim: "Think on paper first" };
const ideas: KeptIdeas = { ideas: [{ id: "22222222-2222-4222-8222-222222222222", body: "Paper is slow, and slow is the point" }] };
const paragraph: KeptParagraph = {
  pieceId: piece,
  place: { id: "33333333-3333-4333-8333-333333333333", ideaId: null, noteId: null },
  paragraph: {
    placed: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        gap: "",
        chosen: "55555555-5555-4555-8555-555555555555",
        tries: [{ id: "55555555-5555-4555-8555-555555555555", body: "Writing is thinking you can check." }],
      },
    ],
    taken: [],
  },
};

/** The keys on this device that hold kept words, without the page that wrote each. */
const keys = () =>
  Object.keys(localStorage)
    .filter((key) => !key.startsWith("hone:refused:"))
    .map((key) => key.split("~")[0])
    .sort();

beforeEach(() => {
  clearScopes();
  localStorage.clear();
  openScope("u1:w1");
  for (const send of [keepClaim, keepIdeas, keepParagraph]) {
    send.mockReset();
    send.mockResolvedValue({});
  }
});

describe("an atomic essay's words kept in the browser", () => {
  it("keeps a claim, the ideas and a paragraph the server refuses, and says why", async () => {
    keepClaim.mockResolvedValue({ error: tooLong, refused: true });
    keepIdeas.mockResolvedValue({ error: "Keep each idea under 500 characters.", refused: true });
    keepParagraph.mockResolvedValue({ error: "That paragraph is too long to keep.", refused: true });

    claimStore.keep(piece, claim);
    await claimStore.save(piece, claim);
    ideasStore.keep(piece, ideas);
    await ideasStore.save(piece, ideas);
    paragraphStore.keep("para-1", paragraph);
    await paragraphStore.save("para-1", paragraph);

    expect(claimStore.kept().map(({ value }) => value.claim)).toEqual([claim.claim]);
    expect(ideasStore.kept().map(({ value }) => value.ideas)).toEqual([ideas.ideas]);
    expect(paragraphStore.kept().map(({ id }) => id)).toEqual(["para-1"]);
    expect(claimStore.refusalOf(piece)).toBe(tooLong);
    expect(ideasStore.refusalOf(piece)).toBe("Keep each idea under 500 characters.");
    expect(paragraphStore.refusalOf("para-1")).toBe("That paragraph is too long to keep.");
  });

  it("leaves another tab's unsent words on the device when this tab's save lands", async () => {
    const theirs = `hone:claim:u1:w1:${piece}~othertab`;
    localStorage.setItem(theirs, JSON.stringify({ claim: "Typed in the other tab, offline" }));

    claimStore.keep(piece, claim);
    await claimStore.save(piece, claim);

    expect(keepClaim).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(theirs)!).claim).toBe("Typed in the other tab, offline");
    expect(keys()).toEqual([`hone:claim:u1:w1:${piece}`]);
  });

  it("keeps unsent words through signing out, for their writer only, and sends them when that writer is back", async () => {
    keepClaim.mockRejectedValue(new TypeError("Failed to fetch"));
    claimStore.keep(piece, claim);
    await claimStore.save(piece, claim);

    clearScopes();
    expect(keys()).toEqual([`hone:claim:u1:w1:${piece}`]);

    keepClaim.mockReset();
    keepClaim.mockResolvedValue({});
    openScope("u2:w2");
    sendKeptPieces();
    expect(claimStore.kept()).toEqual([]);
    expect(keepClaim).not.toHaveBeenCalled();
    clearScopes();
    expect(keys()).toEqual([`hone:claim:u1:w1:${piece}`]);

    openScope("u1:w1");
    sendKeptPieces();
    await claimStore.whenSaved(piece);
    expect(keepClaim).toHaveBeenCalledWith("u1", piece, expect.objectContaining({ claim: claim.claim }));
    expect(keys()).toEqual([]);
  });
});
