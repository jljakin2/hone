import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { bodyMax, sourceMax, titleMax } from "./note-input";
import { isNoteFields, refusalFor, saveNoteFields } from "./note-save";

const id = "0b5b1a2c-3d4e-4f60-8a7b-9c8d7e6f5a4b";
const fields = { title: " Paper first ", kind: "idea" as const, source: "  ", body: "One\r\ntwo\rthree" };

describe("isNoteFields", () => {
  it("takes a whole note and nothing else", () => {
    expect(isNoteFields(fields)).toBe(true);
    expect(isNoteFields({ ...fields, kind: "poem" })).toBe(false);
    expect(isNoteFields({ ...fields, body: 3 })).toBe(false);
    expect(isNoteFields({ title: "", kind: "idea", source: "" })).toBe(false);
    expect(isNoteFields(null)).toBe(false);
  });
});

describe("refusalFor", () => {
  it("refuses only what the server would never keep", () => {
    expect(refusalFor(fields)).toBeUndefined();
    expect(refusalFor({ ...fields, body: "😀".repeat(500_000) })).toBeUndefined();
    expect(refusalFor({ ...fields, body: "x".repeat(500_001) })).toBe("Too long to keep as one note. Split it.");
    expect(refusalFor({ ...fields, title: "" })).toBeUndefined();
    expect(refusalFor({ ...fields, title: "x".repeat(titleMax + 1) })).toBe(
      `Keep the title under ${titleMax} characters.`,
    );
    expect(refusalFor({ ...fields, source: "x".repeat(sourceMax + 1) })).toBe(
      `Keep the source under ${sourceMax} characters.`,
    );
    expect(refusalFor({ ...fields, body: "x".repeat(bodyMax + 1) })).toBe("Too long to keep as one note. Split it.");
  });
});

describe("saveNoteFields", () => {
  it("writes the whole note to a filed note: title and source trimmed, an empty source cleared, line ends plain", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [{ id }] } });
    expect(await saveNoteFields(client, id.toUpperCase(), fields)).toEqual({});
    const [update] = callsTo("notes", "update");
    expect(update.args[0]).toMatchObject({ title: "Paper first", kind: "idea", source: null, body: "One\ntwo\nthree" });
    expect(callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["id", id],
      ["in_inbox", false],
    ]);
  });

  it("keeps the title the note had while the writer leaves it empty", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [{ id }] } });
    await saveNoteFields(client, id, { ...fields, title: "  " });
    expect(callsTo("notes", "update")[0].args[0]).not.toHaveProperty("title");
  });

  it("refuses words it will never keep without asking the database", async () => {
    const { client, calls } = fakeSupabase();
    expect(await saveNoteFields(client, id, { ...fields, body: "x".repeat(bodyMax + 1) })).toEqual({
      error: "Too long to keep as one note. Split it.",
      refused: true,
    });
    expect(calls).toEqual([]);
  });

  it("says a note that has gone is gone, so the page stops trying", async () => {
    const { client } = fakeSupabase({ notes: { data: [] } });
    expect(await saveNoteFields(client, id, fields)).toEqual({
      error: "This note is gone, so these words were not kept.",
      refused: true,
    });
  });

  it("asks to be tried again when the database fails or the id is not one", async () => {
    const { client } = fakeSupabase({ notes: { error: { message: "down" } } });
    expect(await saveNoteFields(client, id, fields)).toEqual({ error: "Not saved yet." });
    expect(await saveNoteFields(client, "not-an-id", fields)).toEqual({ error: "Not saved yet." });
  });
});
