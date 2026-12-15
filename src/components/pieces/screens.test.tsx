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
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: () => {
    throw new Error("not found");
  },
}));

const { IdeasSkeleton, IdeasStep, PieceHeader, PieceHeaderSkeleton, Pieces } = await import("./screens");

afterEach(cleanup);

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const params = Promise.resolve({ id: pieceId.toUpperCase() });

describe("Pieces", () => {
  it("lists the writer's pieces", async () => {
    fake = fakeSupabase({
      pieces: { data: [{ id: "p1", claim: "Writing is thinking", updated_at: "2026-12-15T00:00:00Z", ideas: [], notes: [] }] },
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
});
