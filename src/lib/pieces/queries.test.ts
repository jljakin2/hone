import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import {
  getBoard,
  getNoteBodies,
  getParagraphs,
  getPiece,
  getPieceClaim,
  listTaggedNotes,
  listPieces,
  listTagCounts,
  noteOpening,
} from "./queries";

describe("listPieces", () => {
  it("takes only the most recent when given a limit", async () => {
    const fake = fakeSupabase({ pieces: { data: [] } });
    await listPieces(fake.client, { limit: 5 });
    expect(fake.callsTo("pieces", "limit")[0].args).toEqual([5]);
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

describe("listTaggedNotes", () => {
  it("lists every note with a tag, by title, with its tags", async () => {
    const fake = fakeSupabase({
      notes: {
        data: [
          { id: "n1", title: "Paper", kind: "story", tagged: [{ tag_id: "t1" }] },
          { id: "n2", title: "Writing", kind: "rant", tagged: [{ tag_id: "t1" }, { tag_id: "t2" }] },
        ],
      },
    });
    expect(await listTaggedNotes(fake.client)).toEqual([
      { id: "n1", title: "Paper", kind: "story", tagIds: ["t1"] },
      { id: "n2", title: "Writing", kind: null, tagIds: ["t1", "t2"] },
    ]);
    expect(fake.callsTo("notes", "select")[0].args).toEqual(["id, title, kind, tagged:note_tags!inner(tag_id)"]);
    expect(fake.callsTo("notes", "order")[0].args).toEqual(["title"]);
  });

  it("passes on an error", async () => {
    const fake = fakeSupabase({ notes: { error: new Error("down") } });
    await expect(listTaggedNotes(fake.client)).rejects.toThrow("down");
  });

  it("reads every page, however many notes have tags", async () => {
    const page = (start: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({ id: `n${start + i}`, title: `Note ${start + i}`, kind: null, tagged: [{ tag_id: "t1" }] }));
    const fake = fakeSupabase({ notes: [{ data: page(0, 1000) }, { data: page(1000, 1) }] });
    const notes = await listTaggedNotes(fake.client);
    expect(notes).toHaveLength(1001);
    expect(fake.callsTo("notes", "range").map((call) => call.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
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

describe("getParagraphs", () => {
  it("reads each paragraph's sentences in order, the taken-out ones apart, and every try in the order written", async () => {
    const fake = fakeSupabase({
      piece_paragraphs: {
        data: [
          {
            id: "g1",
            idea_id: "i1",
            note_id: null,
            sentences: [
              {
                id: "s2",
                position: 1,
                gap: "",
                chosen_try: "t3",
                tries: [{ id: "t3", body: "Second.", position: 0 }],
              },
              {
                id: "s1",
                position: 0,
                gap: " ",
                chosen_try: "t2",
                tries: [
                  { id: "t2", body: "First, again.", position: 1 },
                  { id: "t1", body: "First.", position: 0 },
                ],
              },
              { id: "s3", position: null, gap: " ", chosen_try: "t4", tries: [{ id: "t4", body: "Out.", position: 0 }] },
            ],
          },
        ],
      },
    });

    expect(await getParagraphs(fake.client, "p1")).toEqual([
      {
        id: "g1",
        ideaId: "i1",
        noteId: null,
        placed: [
          {
            id: "s1",
            gap: " ",
            chosen: "t2",
            tries: [
              { id: "t1", body: "First." },
              { id: "t2", body: "First, again." },
            ],
          },
          { id: "s2", gap: "", chosen: "t3", tries: [{ id: "t3", body: "Second." }] },
        ],
        taken: [{ id: "s3", gap: " ", chosen: "t4", tries: [{ id: "t4", body: "Out." }] }],
      },
    ]);
    expect(fake.callsTo("piece_paragraphs", "eq")[0].args).toEqual(["piece_id", "p1"]);
  });

  it("passes on an error", async () => {
    await expect(getParagraphs(fakeSupabase({ piece_paragraphs: { error: new Error("down") } }).client, "p1")).rejects.toThrow(
      "down",
    );
  });
});

describe("getNoteBodies", () => {
  it("reads the bodies of the notes asked for, and nothing when none are", async () => {
    const fake = fakeSupabase({ notes: { data: [{ id: "n1", body: "Body" }] } });
    expect(await getNoteBodies(fake.client, ["n1"])).toEqual(new Map([["n1", "Body"]]));
    expect(fake.callsTo("notes", "in")[0].args).toEqual(["id", ["n1"]]);
    expect(await getNoteBodies(fake.client, [])).toEqual(new Map());
    await expect(getNoteBodies(fakeSupabase({ notes: { error: new Error("down") } }).client, ["n1"])).rejects.toThrow("down");
  });
});

describe("noteOpening", () => {
  const head = "2022-07-24\nTags: [[growth|#growth]], #mindfulness\n# Woman who searched\n";
  const own = "\n# 🦉 Lesson\nWhat you look for is here.\n\n# 🗣️ Story\nA woman searched.\n";
  const said = "Waking Up";
  const from = (body: string, more = {}) => ({ title: "Woman who searched", body, source: said, source_path: "Stories/Woman.md", scaffold: null, ...more });

  it.each([
    ["one line of source", `\n# ℹ️ Source\n${said}\n`],
    ["a source the note does not have", "\n# ℹ️ Source\nSomething else\n"],
    ["three lines of source", `\n# ℹ️ Sources\n- ${said}\n- [[Deep Work]]\n\n- https://example.com\n`],
    ["no source", ""],
  ])("is a vault note's own words alone, with %s", (_, tail) => {
    const words = "What you look for is here. A woman searched.";
    expect(noteOpening(from(head + own + tail))).toBe(words);
    // With its lines recorded at import, and in a note that did not come from a file.
    expect(noteOpening(from(head + own + tail, { scaffold: `date,tags,title${tail ? "+source" : ""}` }))).toBe(words);
    expect(noteOpening(from(head + own + tail, { source_path: null }))).toBe(words);
  });

  it("is empty for a note that is only scaffolding", () => {
    expect(noteOpening(from(`${head}\n# ℹ️ Source\n${said}\n`))).toBe("");
    expect(noteOpening(from(`${head}\n# ℹ️ Source\nOne\nTwo\nThree\n`))).toBe("");
  });

  it("ends a long one at a word, and says it goes on", () => {
    const words = noteOpening(from("Sentence after sentence. ".repeat(40)));
    expect(words).toMatch(/(Sentence|after|sentence\.)…$/);
    expect(words.length).toBeLessThanOrEqual(401);
  });
});
