import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearScopes, openScope, someoneElseSignedIn } from "@/lib/kept-store";

import { noteStore, openNote, sendKeptNotes } from "./note-store";

const fields = { title: "A letter to a later self", kind: "idea" as const, source: "", body: "Half a thought" };
const fetchMock = vi.fn();

beforeEach(() => {
  localStorage.clear();
  openScope("u1:w1");
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});


/** What this page keeps under a key: each open page keeps under its own (lib/kept-store.ts). */
const keptAt = (key: string) => {
  const found = Object.keys(localStorage).find((one) => one === key || one.startsWith(`${key}~`));
  return found === undefined ? null : localStorage.getItem(found);
};

describe("a note's words kept in the browser", () => {
  it("keeps every change under the writer and workspace, and forgets it once saved", async () => {
    noteStore.keep("n1", fields);
    expect(keptAt("hone:note:u1:w1:n1")).toBe(JSON.stringify(fields));

    await noteStore.save("n1", fields);
    expect(fetchMock).toHaveBeenCalledWith(
      "/note-save",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ writer: "u1", id: "n1", fields }) }),
    );
    expect(keptAt("hone:note:u1:w1:n1")).toBeNull();
  });

  it("puts back only the signed-in writer's own words", () => {
    noteStore.keep("mine", fields);
    openScope("u2:w2");
    noteStore.keep("theirs", { ...fields, body: "Not yours" });
    expect(noteStore.kept().map(({ id }) => id)).toEqual(["theirs"]);
    openScope("u1:w1");
    expect(noteStore.kept()).toEqual([{ id: "mine", value: fields }]);
  });

  it("keeps everyone's words on this device on signing out, and shows them to nobody", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Too long to keep as one note. Split it.", refused: true }));
    noteStore.keep("n1", fields);
    await noteStore.save("n1", fields);
    clearScopes();
    expect(keptAt("hone:note:u1:w1:n1")).toBe(JSON.stringify(fields));
    expect(noteStore.kept()).toEqual([]);
    openScope("u1:w1");
    expect(noteStore.kept()).toEqual([{ id: "n1", value: fields }]);
  });

  it("keeps the words and tries again when the save fails, as when offline", async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    noteStore.keep("n1", fields);
    await noteStore.save("n1", fields);
    expect(noteStore.isRetrying("n1")).toBe(true);
    expect(keptAt("hone:note:u1:w1:n1")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(2000);
    await noteStore.whenSaved("n1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(noteStore.isRetrying("n1")).toBe(false);
    expect(keptAt("hone:note:u1:w1:n1")).toBeNull();
  });

  it("stops and says why when the server refuses for good", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Too long to keep as one note. Split it.", refused: true }));
    noteStore.keep("n1", fields);
    await noteStore.save("n1", fields);
    expect(noteStore.refusalOf("n1")).toBe("Too long to keep as one note. Split it.");
    expect(noteStore.isRetrying("n1")).toBe(false);
    expect(keptAt("hone:note:u1:w1:n1")).not.toBeNull();
  });

  it("sends what was left unsent when the app opens", async () => {
    noteStore.keep("left", fields);
    sendKeptNotes();
    await noteStore.whenSaved("left");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(noteStore.kept()).toEqual([]);
  });

  it("sends no POST to /note-save on app open for a copy the server refused for good, on a later visit too", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Too long to keep as one note. Split it.", refused: true }));
    noteStore.keep("long", fields);
    await noteStore.save("long", fields);
    fetchMock.mockClear();

    sendKeptNotes();
    // A later visit: the page loads afresh, with only what the browser kept.
    vi.resetModules();
    const later = await import("./note-store");
    (await import("@/lib/kept-store")).openScope("u1:w1");
    later.sendKeptNotes();
    expect(later.noteStore.refusalOf("long")).toBe("Too long to keep as one note. Split it.");
    expect(later.noteStore.kept()).toEqual([{ id: "long", value: fields }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets go of words for a note that has gone when no page shows them, and keeps them while one does", async () => {
    const gone = { error: "This was deleted, so these words were not kept.", refused: true };
    fetchMock.mockImplementation(async () => Response.json(gone));
    noteStore.keep("unseen", fields);
    noteStore.keep("shown", fields);
    const close = openNote("shown");
    sendKeptNotes();
    await noteStore.whenSaved("unseen");
    await noteStore.whenSaved("shown");
    await Promise.resolve();
    expect(noteStore.kept().map(({ id }) => id)).toEqual(["shown"]);
    expect(noteStore.refusalOf("shown")).toBe(gone.error);
    close();
  });

  it("stops rather than retrying when the server turns the request away", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "These words could not be kept.", refused: true }, { status: 403 }));
    noteStore.keep("n1", fields);
    await noteStore.save("n1", fields);
    expect(noteStore.isRetrying("n1")).toBe(false);
    expect(noteStore.refusalOf("n1")).toBe("These words could not be kept.");
  });

  it("does not hold on to a refusal that was true only while someone else was signed in", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: someoneElseSignedIn, refused: true }));
    noteStore.keep("n1", fields);
    await noteStore.save("n1", fields);
    expect(noteStore.refusalOf("n1")).toBe(someoneElseSignedIn);
    vi.resetModules();
    const later = await import("./note-store");
    (await import("@/lib/kept-store")).openScope("u1:w1");
    fetchMock.mockClear();
    later.sendKeptNotes();
    await later.noteStore.whenSaved("n1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends a long note as the page closes only while it fits the browser's limit, counted in bytes", async () => {
    await noteStore.save("short", fields);
    // Under 60,000 characters, but each takes three bytes.
    await noteStore.save("long", { ...fields, body: "語".repeat(25_000) });
    const [[, short], [, long]] = fetchMock.mock.calls as [string, RequestInit][];
    expect(short.keepalive).toBe(true);
    expect(long.keepalive).toBe(false);
  });
});
