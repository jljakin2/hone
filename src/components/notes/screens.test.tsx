import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => fake.client,
}));
vi.mock("@/lib/notes/actions", () => ({
  deleteNote: vi.fn(),
  restoreNote: vi.fn(),
  dropNoteImages: vi.fn(),
  addTag: vi.fn(),
  createTag: vi.fn(),
  removeTag: vi.fn(),
  findNotesToLink: vi.fn(),
  linkNotes: vi.fn(),
  unlinkNotes: vi.fn(),
}));
vi.mock("@/lib/pieces/actions", () => ({ startPieceFromNotes: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/notecards",
  notFound: () => {
    throw new Error("not found");
  },
}));

const { BackToPiece, Notecards } =
  await import("./screens");

afterEach(cleanup);

const noteId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const tagId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const row = {
  id: noteId,
  title: "Why drafts stall",
  kind: "question",
  created_at: "2026-12-10T09:00:00Z",
  tags: [],
};

describe("Notecards", () => {
  it("treats a tag that is not one of the writer's as no filter", async () => {
    const strangerTag = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
    fake = fakeSupabase({
      notes: { data: [row] },
      tags: { data: [{ id: tagId, name: "paper" }] },
    });
    render(
      await Notecards({ searchParams: Promise.resolve({ tag: strangerTag }) }),
    );

    expect(fake.callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["in_inbox", false],
    ]);
    const filter = screen.getByRole("combobox", { name: "Filter by tag" });
    expect(filter.textContent).toContain("All tags");
    expect(filter.textContent).not.toContain(strangerTag);
    expect(screen.getByText("Why drafts stall")).toBeTruthy();
  });
});

describe("NoteScreen", () => {
  it("offers no way back for a bad id or a piece that is not one of the writer's", async () => {
    fake = fakeSupabase({ pieces: { data: null } });
    expect(
      await BackToPiece({ searchParams: Promise.resolve({ piece: "nope" }) }),
    ).toBeNull();
    expect(await BackToPiece({ searchParams: Promise.resolve({}) })).toBeNull();
    expect(fake.callsTo("pieces")).toEqual([]);

    expect(
      await BackToPiece({
        searchParams: Promise.resolve({
          piece: "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d",
        }),
      }),
    ).toBeNull();
    expect(fake.callsTo("pieces")).not.toEqual([]);
  });
});
