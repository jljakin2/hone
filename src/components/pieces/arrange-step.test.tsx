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
// The board needs a real browser to draw; here it shows what it was given.
vi.mock("./arrange", () => ({
  Arrange: (props: object) => <pre data-testid="arrange">{JSON.stringify(props)}</pre>,
}));

const { ArrangeSkeleton, ArrangeStep } = await import("./arrange-step");

afterEach(cleanup);

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const params = Promise.resolve({ id: pieceId.toUpperCase() });

describe("ArrangeStep", () => {
  it("gives the board every idea and gathered note, and the cards placed with what each holds", async () => {
    fake = fakeSupabase({
      pieces: {
        data: {
          id: pieceId,
          claim: "Think on paper first",
          ideas: [{ id: "i1", body: "Open with the stall", position: 0, created_at: "2026-12-15T00:00:00Z" }],
          notes: [{ created_at: "2026-12-15T00:00:00Z", note: { id: "n1", title: "Paper beats screens", kind: "story" } }],
        },
      },
      board_cards: {
        data: [
          { id: "c1", idea_id: null, note_id: "n1", x: 10, y: 20 },
          // A card whose idea is gone is not drawn, nor are its arrows.
          { id: "c2", idea_id: "gone", note_id: null, x: 0, y: 0 },
        ],
      },
      board_arrows: { data: [{ id: "a1", from_card: "c1", to_card: "c2" }] },
    });

    render(await ArrangeStep({ params }));
    const paper = { kind: "note", id: "n1", text: "Paper beats screens", noteKind: "story" };
    expect(JSON.parse(screen.getByTestId("arrange").textContent ?? "")).toEqual({
      pieceId,
      items: [{ kind: "idea", id: "i1", text: "Open with the stall" }, paper],
      cards: [{ id: "c1", item: paper, x: 10, y: 20 }],
      arrows: [],
    });
  });
});

describe("ArrangeSkeleton", () => {
  it("holds the shape of the arrange step while loading", () => {
    const { container } = render(<ArrangeSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(6);
  });

});
