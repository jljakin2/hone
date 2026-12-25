import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changedSomewhereElse, clearScopes, openScope, type SaveResult, waitingScope } from "@/lib/kept-store";
import { tokenOf } from "@/lib/token";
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

type CaptureResult = SaveResult<{ body: string; createdAt: string }>;
const saveCapture = vi.fn<(writer: string, id: string, body: string, createdAt?: string, bases?: string[]) => Promise<CaptureResult>>();
vi.mock("@/lib/notes/capture-actions", () => ({
  saveCapture: (writer: string, id: string, body: string, createdAt?: string, bases?: string[]) =>
    saveCapture(writer, id, body, createdAt, bases),
}));
vi.mock("@/components/inbox/upload", () => ({ callOffSending: async () => {} }));
vi.mock("@/components/inbox/image-store", () => ({ clearImages: async () => {} }));

const { claimStore, ideasStore, paragraphStore, sendKeptPieces } = await import("./piece-store");
const captures = await import("@/components/inbox/capture-store");
const { leave, onLeave } = await import("@/lib/auth/leave");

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
  saveCapture.mockReset();
  saveCapture.mockResolvedValue({});
});

afterEach(() => vi.unstubAllGlobals());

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

  it("sets a capture's words aside, and keeps both, when the saved copy changed on another device", async () => {
    captures.seen("c1", "Base", "t");
    captures.keep("c1", "Base, older words from this device", "t");
    saveCapture.mockResolvedValue({
      error: changedSomewhereElse,
      refused: true,
      conflict: true,
      current: { body: "Base, newer words from the other device", createdAt: "t" },
    });
    const shown = vi.fn();
    captures.onAside("c1", shown);

    await captures.save("c1", "Base, older words from this device", "t");

    // The save said which copy this device had seen, so the server could tell.
    expect(saveCapture).toHaveBeenCalledWith("u1", "c1", "Base, older words from this device", "t", expect.arrayContaining([tokenOf("Base")]));
    expect(shown).toHaveBeenCalledWith("Base, newer words from the other device");
    expect(captures.asideOf("c1")).toEqual(["Base, older words from this device"]);
    expect(captures.keptCaptures()).toEqual([]);
    expect(captures.isRetrying("c1")).toBe(false);
  });

  it("sets aside words kept on an earlier visit for a capture that has changed since, before sending them", () => {
    captures.seen("c1", "Base", "t");
    captures.keep("c1", "Base, older", "t");
    // The page is opened again, and the server sends a copy this device never saw.
    clearScopes();
    openScope("u1:w1");
    captures.seen("c1", "Base, newer", "t");

    expect(captures.asideOf("c1")).toEqual(["Base, older"]);
    expect(saveCapture).not.toHaveBeenCalled();
  });

  it("keeps a new capture typed while the workspace could not be read, and sends it once the writer's scope opens", async () => {
    clearScopes();
    openScope(waitingScope("u1"));
    saveCapture.mockRejectedValue(new TypeError("Failed to fetch"));
    captures.keep("c2", "Typed while nothing would load", "t");
    await captures.save("c2", "Typed while nothing would load", "t");
    expect(keys()).toEqual(["hone:capture:u1:waiting:c2"]);

    // Another writer's scope never sees it; the writer's own takes it up and sends it.
    clearScopes();
    openScope("u2:w2");
    expect(captures.keptCaptures()).toEqual([]);
    clearScopes();
    saveCapture.mockReset();
    saveCapture.mockResolvedValue({});
    openScope("u1:w1");
    captures.sendKeptCaptures();
    await captures.whenSaved("c2");
    expect(saveCapture).toHaveBeenCalledWith("u1", "c2", "Typed while nothing would load", "t", undefined);
    expect(keys()).toEqual([]);
  });
});

describe("signing out", () => {
  const assign = vi.fn();
  const ask = vi.fn<(unsent: number, loose: boolean) => Promise<boolean>>();
  const failed = vi.fn();
  let stop = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    assign.mockReset();
    ask.mockReset();
    failed.mockReset();
    vi.stubGlobal("location", { assign });
    stop = onLeave({ ask, failed });
    // Two things unsent: one on this page, one left by another tab.
    keepClaim.mockRejectedValue(new TypeError("Failed to fetch"));
    claimStore.keep(piece, claim);
    localStorage.setItem("hone:capture:u1:w1:c9~othertab", JSON.stringify({ body: "In another tab", createdAt: "t" }));
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  const leaving = async () => {
    const done = leave();
    await vi.advanceTimersByTimeAsync(3000);
    await done;
  };

  it("asks about everything unsent on the device, and stays signed in with every word if the writer says no", async () => {
    ask.mockResolvedValue(false);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await leaving();
    expect(ask).toHaveBeenCalledWith(2, false);
    expect(fetch).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(keys()).toEqual(["hone:capture:u1:w1:c9", `hone:claim:u1:w1:${piece}`]);
  });

  it("signs out and keeps every unsent word on the device for its writer", async () => {
    ask.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await leaving();
    expect(assign).toHaveBeenCalledWith("/sign-in");
    expect(keys()).toEqual(["hone:capture:u1:w1:c9", `hone:claim:u1:w1:${piece}`]);
    openScope("u2:w2");
    expect(claimStore.kept()).toEqual([]);
    expect(captures.keptCaptures()).toEqual([]);
  });

  it("says the writer is still signed in when the sign-out did not reach the server or was not done", async () => {
    ask.mockResolvedValue(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    await leaving();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
    expect(keys()).toEqual(["hone:capture:u1:w1:c9", `hone:claim:u1:w1:${piece}`]);
  });
});
