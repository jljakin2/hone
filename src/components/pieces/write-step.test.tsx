import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));
// The page is tested on its own; here it shows what it was given.
vi.mock("./write", () => ({
  Write: (props: object) => <pre data-testid="write">{JSON.stringify(props)}</pre>,
}));

const { WriteSkeleton, WriteStep } = await import("./write-step");

afterEach(cleanup);

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const params = Promise.resolve({ id: pieceId });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("WriteStep", () => {
  it("gives every idea and note a paragraph, keeps what is written, and sets apart words whose card is gone", async () => {
    fake = fakeSupabase({
      pieces: {
        data: {
          id: pieceId,
          claim: "Think on paper first",
          ideas: [
            { id: "i1", body: "Open with the stall", position: 0, created_at: "2026-12-15T00:00:00Z" },
            { id: "i2", body: "Close on the habit", position: 1, created_at: "2026-12-15T00:00:00Z" },
          ],
          notes: [{ created_at: "2026-12-15T00:00:00Z", note: { id: "n1", title: "Paper beats screens", kind: "story" } }],
        },
      },
      board_cards: { data: [{ id: "c1", idea_id: "i1", note_id: null, x: 0, y: 0 }] },
      board_arrows: { data: [] },
      piece_paragraphs: {
        data: [
          {
            id: "g1",
            idea_id: "i1",
            note_id: null,
            sentences: [{ id: "s1", position: 0, gap: "", chosen_try: "t1", tries: [{ id: "t1", body: "Stuck.", position: 0 }] }],
          },
          { id: "g2", idea_id: null, note_id: null, sentences: [] },
        ],
      },
      notes: { data: [{ id: "n1", body: "In the margin." }] },
    });

    render(await WriteStep({ params }));
    const props = JSON.parse(screen.getByTestId("write").textContent ?? "");
    expect(props.pieceId).toBe(pieceId);
    expect(props.items.map((item: { id: string }) => item.id)).toEqual(["i1", "i2", "n1"]);
    expect(props.noteBodies).toEqual({ n1: "In the margin." });

    expect(props.paragraphs["idea:i1"].place).toEqual({ id: "g1", ideaId: "i1", noteId: null });
    expect(props.paragraphs["idea:i1"].paragraph.placed[0].tries).toEqual([{ id: "t1", body: "Stuck." }]);
    expect(props.paragraphs["idea:i2"].place).toEqual({ id: expect.stringMatching(uuid), ideaId: "i2", noteId: null });
    expect(props.paragraphs["idea:i2"].paragraph).toEqual({ placed: [], taken: [] });
    expect(props.paragraphs["note:n1"].place).toMatchObject({ ideaId: null, noteId: "n1" });

    expect(props.gone).toEqual([
      { place: { id: "g2", ideaId: null, noteId: null }, paragraph: { id: "g2", ideaId: null, noteId: null, placed: [], taken: [] } },
    ]);
  });
});

describe("WriteSkeleton", () => {
  it("holds the shape of the write step while loading", () => {
    const { container } = render(<WriteSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
  });
});
