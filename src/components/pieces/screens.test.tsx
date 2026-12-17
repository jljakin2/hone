import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));
vi.mock("@/lib/pieces/actions", () => ({
  saveClaim: vi.fn(),
  addIdeas: vi.fn(),
  updateIdea: vi.fn(),
  removeIdea: vi.fn(),
  reorderIdeas: vi.fn(),
  findNotes: vi.fn(),
  gatherNote: vi.fn(),
  removeGatheredNote: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSelectedLayoutSegment: () => null,
  notFound: () => {
    throw new Error("not found");
  },
}));

const { GatherSkeleton, GatherStep, IdeasSkeleton, IdeasStep, PieceHeader, PieceHeaderSkeleton, Pieces } =
  await import("./screens");

afterEach(cleanup);

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const params = Promise.resolve({ id: pieceId.toUpperCase() });

describe("Pieces", () => {
  it("lists the writer's pieces", async () => {
    fake = fakeSupabase({
      pieces: { data: [{ id: "p1", claim: "Writing is thinking", updated_at: "2026-12-15T00:00:00Z", ideas: [], notes: [], cards: [], paragraphs: [] }] },
    });
    render(await Pieces());
    expect(screen.getByRole("link", { name: /Writing is thinking/ })).toBeTruthy();
  });
});

describe("PieceHeader", () => {
  it("shows the steps and the claim, asking for a first guess when there is none", async () => {
    fake = fakeSupabase({ pieces: { data: { id: pieceId, claim: "", ideas: [], notes: [] } } });
    render(await PieceHeader({ params }));
    expect(screen.getByRole("navigation", { name: "Steps" })).toBeTruthy();
    const claim = screen.getByRole("textbox", { name: "Claim" });
    expect(document.activeElement).toBe(claim);
    expect(fake.callsTo("pieces", "eq")[0].args).toEqual(["id", pieceId]);
  });

  it("is not found for a bad id or a piece the writer cannot see", async () => {
    await expect(PieceHeader({ params: Promise.resolve({ id: "nope" }) })).rejects.toThrow("not found");
    fake = fakeSupabase({ pieces: { data: null } });
    await expect(PieceHeader({ params })).rejects.toThrow("not found");
  });
});

describe("IdeasStep", () => {
  it("shows the ideas, the gathered notes and a way to open any note", async () => {
    fake = fakeSupabase({
      pieces: {
        data: {
          id: pieceId,
          claim: "Writing is thinking",
          ideas: [],
          notes: [{ created_at: "2026-12-15T00:00:00Z", note: { id: "n1", title: "Paper beats screens", kind: "story" } }],
        },
      },
    });
    render(await IdeasStep({ params }));

    // With a claim and no ideas, the cursor waits in the blank row.
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "New idea" }));
    expect(screen.getByRole("link", { name: /Paper beats screens/ }).getAttribute("href")).toBe(
      `/notes/n1?piece=${pieceId}`,
    );
    expect(screen.getByRole("combobox", { name: "Open a note" })).toBeTruthy();
  });

  it("is not found for a piece the writer cannot see", async () => {
    fake = fakeSupabase({ pieces: { data: null } });
    await expect(IdeasStep({ params })).rejects.toThrow("not found");
  });
});

describe("GatherStep", () => {
  const craft = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
  const gone = "1c2d3e4f-5061-4b7c-9d8e-0f1a2b3c4d5e";

  it("ticks the tags in the address, lists the notes under them and draws the stones around what is gathered", async () => {
    fake = fakeSupabase({
      pieces: {
        data: {
          id: pieceId,
          claim: "",
          ideas: [],
          notes: [
            { created_at: "2026-12-15T00:00:00Z", note: { id: "n1", title: "Writing is thinking", kind: "idea" } },
            { created_at: "2026-12-15T00:00:01Z", note: { id: "n2", title: "Paper beats screens", kind: "story" } },
          ],
        },
      },
      tags: { data: [{ id: craft, name: "craft", notes: [{ count: 1 }] }] },
      notes: {
        data: [
          { id: "n3", title: "Sleep on a draft", kind: "experiment", tagged: [{ tag_id: craft }] },
          { id: "n4", title: "Under another tag", kind: "idea", tagged: [{ tag_id: gone }] },
        ],
      },
      note_links: { data: [{ note_a: "n1", note_b: "n9", a: { id: "n1", title: "Writing is thinking" }, b: { id: "n9", title: "A claim is a bet" } }] },
    });
    render(
      await GatherStep({
        params,
        searchParams: Promise.resolve({ tag: [craft.toUpperCase(), gone, "nope", craft] }),
      }),
    );

    // What is not an id, or not one of the writer's tags, is not ticked.
    expect(screen.getByRole("checkbox", { name: "craft 1 note" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("link", { name: /Under another tag/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Add Sleep on a draft" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Sleep on a draft/ }).getAttribute("href")).toBe(
      `/notes/n3?piece=${pieceId}&step=gather&tag=${craft}`,
    );
    // A piece with no claim yet still sits in the middle of its stones.
    expect(screen.getByText("No claim yet")).toBeTruthy();
    const near = screen.getByRole("list", { name: "Gathered for this piece" });
    // The near stones; the ones a step further hang under them.
    expect([...near.querySelectorAll(":scope > li > a")].map((link) => link.textContent)).toEqual([
      "Paper beats screens",
      "Writing is thinking",
    ]);
    expect(screen.getByRole("link", { name: "A claim is a bet" })).toBeTruthy();
  });

  it("lists no notes under tags when none is ticked", async () => {
    fake = fakeSupabase({
      pieces: { data: { id: pieceId, claim: "A claim", ideas: [], notes: [] } },
      tags: { data: [] },
      notes: { data: [] },
    });
    render(await GatherStep({ params, searchParams: Promise.resolve({ tag: "nope" }) }));
    expect(screen.getByText("Tick a tag to see the notes under it.")).toBeTruthy();
  });
});

describe("skeletons", () => {
  it("hold the shape of the header and the ideas while loading", () => {
    const { container } = render(
      <>
        <PieceHeaderSkeleton />
        <IdeasSkeleton />
      </>,
    );
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(7);
  });

  it("hold the shape of the gather step while loading", () => {
    const { container } = render(<GatherSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(10);
  });
});
