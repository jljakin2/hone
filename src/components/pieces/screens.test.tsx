import { cleanup, render } from "@testing-library/react";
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

const { GatherSkeleton, IdeasSkeleton, IdeasStep, PieceHeader, PieceHeaderSkeleton } =
  await import("./screens");

afterEach(cleanup);

const pieceId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const params = Promise.resolve({ id: pieceId.toUpperCase() });

describe("PieceHeader", () => {
  it("is not found for a bad id or a piece the writer cannot see", async () => {
    await expect(PieceHeader({ params: Promise.resolve({ id: "nope" }) })).rejects.toThrow("not found");
    fake = fakeSupabase({ pieces: { data: null } });
    await expect(PieceHeader({ params })).rejects.toThrow("not found");
  });
});

describe("IdeasStep", () => {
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

  it("hold the shape of the gather step while loading", () => {
    const { container } = render(<GatherSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(10);
  });
});
