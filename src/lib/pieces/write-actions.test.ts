import { beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import type { Paragraph } from "./sentences";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => fake.client,
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { saveParagraph } = await import("./write-actions");

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const ideaId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const paragraphId = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
const [s1, s2, t1, t2, t3] = [
  "1c2d3e4f-5061-4b7c-9d8e-0f1a2b3c4d5e",
  "2d3e4f50-6172-4c8d-8e9f-1a2b3c4d5e6f",
  "3e4f5061-7283-4d9e-9fa0-2b3c4d5e6f70",
  "4f506172-8394-4eaf-8ab1-3c4d5e6f7081",
  "50617283-94a5-4fb0-9bc2-4d5e6f708192",
];
const failed = { error: "That didn't save. Try again." };
const place = { id: paragraphId, ideaId, noteId: null };

const paragraph: Paragraph = {
  placed: [
    {
      id: s1,
      gap: " ",
      chosen: t2,
      tries: [
        { id: t1, body: "First." },
        { id: t2, body: "First, again." },
      ],
    },
  ],
  taken: [{ id: s2, gap: "", chosen: t3, tries: [{ id: t3, body: "Out." }] }],
};

beforeEach(() => {
  fake = fakeSupabase();
});

describe("saveParagraph", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(saveParagraph(pieceId, place, paragraph, 0)).rejects.toThrow("redirect /sign-in");
  });

  it("saves the paragraph whole, its sentences in order and the taken-out ones after", async () => {
    fake = fakeSupabase({ save_paragraph: { data: 4 } });
    expect(await saveParagraph(pieceId, place, paragraph, 3)).toEqual({ revision: 4 });
    expect(fake.callsTo("save_paragraph", "rpc")[0].args).toEqual([
      {
        paragraph: paragraphId,
        piece: pieceId,
        idea: ideaId,
        note: null,
        seen: 3,
        sentences: [
          { id: s1, placed: true, gap: " ", chosen: t2, tries: paragraph.placed[0].tries },
          { id: s2, placed: false, gap: "", chosen: t3, tries: paragraph.taken[0].tries },
        ],
      },
    ]);
  });

  it("says so when the database refuses", async () => {
    fake = fakeSupabase({ save_paragraph: { error: { message: "no" } } });
    expect(await saveParagraph(pieceId, place, paragraph, 0)).toEqual(failed);
  });

  it("tells a page showing an older paragraph to reload instead of overwriting it", async () => {
    fake = fakeSupabase({ save_paragraph: { error: { code: "40001", message: "The paragraph changed somewhere else." } } });
    expect(await saveParagraph(pieceId, place, paragraph, 1)).toEqual({
      error: "This paragraph changed in another tab or window. Reload the page to see it.",
      stale: true,
    });
  });

  // Stored as the database has the paragraph above, the taken-out sentence first.
  const stored = (revision: number, firstBody = "First.") => ({
    id: paragraphId,
    idea_id: ideaId,
    note_id: null,
    revision,
    sentences: [
      { id: s2, position: null, gap: "", chosen_try: t3, tries: [{ id: t3, body: "Out.", position: 0 }] },
      {
        id: s1,
        position: 0,
        gap: " ",
        chosen_try: t2,
        tries: [
          { id: t2, body: "First, again.", position: 1 },
          { id: t1, body: firstBody, position: 0 },
        ],
      },
    ],
  });

  it("takes a save sent again after its answer was lost as saved, when it had landed", async () => {
    fake = fakeSupabase({
      save_paragraph: { error: { code: "40001", message: "The paragraph changed somewhere else." } },
      piece_paragraphs: { data: stored(4) },
    });
    // As the page builds a sentence, its fields in another order.
    const asTyped = { ...paragraph, placed: paragraph.placed.map(({ id, tries, chosen, gap }) => ({ id, tries, chosen, gap })) };
    expect(await saveParagraph(pieceId, place, asTyped, 3)).toEqual({ revision: 4 });
    expect(fake.callsTo("piece_paragraphs", "eq")[0].args).toEqual(["id", paragraphId]);
  });

  it("still says the paragraph changed elsewhere when what is stored is not what was sent", async () => {
    const stale = { error: "This paragraph changed in another tab or window. Reload the page to see it.", stale: true };
    fake = fakeSupabase({
      save_paragraph: { error: { code: "40001", message: "The paragraph changed somewhere else." } },
      piece_paragraphs: { data: stored(4, "Typed in another tab.") },
    });
    expect(await saveParagraph(pieceId, place, paragraph, 3)).toEqual(stale);
    fake = fakeSupabase({
      save_paragraph: { error: { code: "40001", message: "The paragraph changed somewhere else." } },
      piece_paragraphs: { data: stored(5) },
    });
    expect(await saveParagraph(pieceId, place, paragraph, 3)).toEqual(stale);
  });

  it("asks for fewer blank lines when there are too many between two sentences", async () => {
    const spaced = { ...paragraph, placed: [{ ...paragraph.placed[0], gap: "\n".repeat(201) }] };
    expect(await saveParagraph(pieceId, place, spaced, 0)).toEqual({
      error: "Leave fewer blank lines between two sentences.",
    });
  });

  it("asks for a shorter sentence when one is too long", async () => {
    const long = { ...paragraph, placed: [{ ...paragraph.placed[0], tries: [{ id: t2, body: "a".repeat(2001) }] }] };
    expect(await saveParagraph(pieceId, place, long, 0)).toEqual({ error: "Keep each sentence under 2,000 characters." });
  });

  it("refuses anything that is not a paragraph, without asking the database", async () => {
    const bad: unknown[] = [
      null,
      { placed: "no", taken: [] },
      { placed: [{ ...paragraph.placed[0], id: "nope" }], taken: [] },
      { placed: [{ ...paragraph.placed[0], chosen: t3 }], taken: [] },
      { placed: [{ ...paragraph.placed[0], gap: "x" }], taken: [] },
      // The database keeps only these spaces between sentences; any other belongs to a sentence.
      { placed: [{ ...paragraph.placed[0], gap: "\u00a0" }], taken: [] },
      { placed: [{ ...paragraph.placed[0], tries: [] }], taken: [] },
      { placed: [{ ...paragraph.placed[0], tries: [{ id: t1, body: "" }] }], taken: [] },
      { placed: [{ ...paragraph.placed[0], tries: [{ id: "nope", body: "x" }] }], taken: [] },
      { placed: [paragraph.placed[0], paragraph.placed[0]], taken: [] },
    ];
    for (const one of bad) expect(await saveParagraph(pieceId, place, one as Paragraph, 0)).toEqual(failed);
    expect(await saveParagraph("nope", place, paragraph, 0)).toEqual(failed);
    expect(await saveParagraph(pieceId, { ...place, id: "nope" }, paragraph, 0)).toEqual(failed);
    expect(await saveParagraph(pieceId, { ...place, noteId: ideaId }, paragraph, 0)).toEqual(failed);
    expect(await saveParagraph(pieceId, { ...place, ideaId: "nope" }, paragraph, 0)).toEqual(failed);
    expect(await saveParagraph(pieceId, place, paragraph, -1)).toEqual(failed);
    expect(fake.calls).toEqual([]);
  });
});
