import { describe, expect, it } from "vitest";

import { isKind, kindLabels, kinds } from "./kinds";
import { isUuid, param, parseNoteForm, parseTagName } from "./note-input";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

describe("kinds", () => {
  it("are the five from the product notes, each with a label", () => {
    expect(kinds).toEqual(["idea", "question", "quote", "story", "experiment"]);
    expect(kinds.map((kind) => kindLabels[kind])).toEqual(["Idea", "Question", "Quote", "Story", "Experiment"]);
  });

  it("knows a kind from anything else", () => {
    expect(isKind("quote")).toBe(true);
    expect(isKind("Quote")).toBe(false);
    expect(isKind(undefined)).toBe(false);
  });
});

describe("parseNoteForm", () => {
  it("keeps the body exactly as typed, apart from line endings", () => {
    const body = "# Heading\r\n\r\n- **bold**  \r\n[[Link]]\n  indented";
    const parsed = parseNoteForm(form({ title: "  A title ", kind: "idea", source: " A book ", body }));

    expect(parsed).toEqual({
      ok: true,
      note: {
        title: "A title",
        kind: "idea",
        source: "A book",
        body: "# Heading\n\n- **bold**  \n[[Link]]\n  indented",
      },
    });
  });

  it("allows no kind and no source", () => {
    expect(parseNoteForm(form({ title: "Quick" }))).toEqual({
      ok: true,
      note: { title: "Quick", kind: null, source: null, body: "" },
    });
  });

  it("asks for a title", () => {
    expect(parseNoteForm(form({ title: "   " }))).toEqual({ ok: false, error: "Give the note a title." });
  });

  it("refuses an unknown kind and over-long fields", () => {
    expect(parseNoteForm(form({ title: "A", kind: "rant" }))).toEqual({ ok: false, error: "Pick one of the kinds." });
    expect(parseNoteForm(form({ title: "A".repeat(301) })).ok).toBe(false);
    expect(parseNoteForm(form({ title: "A", source: "s".repeat(2001) })).ok).toBe(false);
  });

  it("says plainly when the body is over the limit, counting characters as the database does", () => {
    expect(parseNoteForm(form({ title: "A", body: "b".repeat(100_001) }))).toEqual({
      ok: false,
      error: "Keep the body under 100,000 characters. It has 100,001.",
    });
    // An emoji is two UTF-16 units in JavaScript but one character in Postgres.
    expect(parseNoteForm(form({ title: "A", body: "🙂".repeat(100_000) })).ok).toBe(true);
    // A CRLF line break is stored as one character.
    expect(parseNoteForm(form({ title: "A", body: "\r\n".repeat(100_000) })).ok).toBe(true);
  });
});

describe("parseTagName", () => {
  it("trims and folds spaces", () => {
    expect(parseTagName("  deep   work ")).toBe("deep work");
  });

  it("refuses empty, over-long and non-text names", () => {
    expect(parseTagName("  ")).toBeNull();
    expect(parseTagName("t".repeat(61))).toBeNull();
    expect(parseTagName(3)).toBeNull();
  });
});

describe("param and isUuid", () => {
  it("reads one trimmed value from the URL", () => {
    expect(param(" notebook ")).toBe("notebook");
    expect(param(["first", "second"])).toBe("first");
    expect(param("  ")).toBeUndefined();
    expect(param(undefined)).toBeUndefined();
  });

  it("knows a uuid", () => {
    expect(isUuid("4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});
