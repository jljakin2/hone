import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => fake.client,
}));
vi.mock("@/lib/notes/actions", () => ({
  updateNote: vi.fn(),
  deleteNote: vi.fn(),
  addTag: vi.fn(),
  createTag: vi.fn(),
  removeTag: vi.fn(),
  findNotesToLink: vi.fn(),
  linkNotes: vi.fn(),
  unlinkNotes: vi.fn(),
}));
vi.mock("@/lib/pieces/actions", () => ({ startPieceFromNotes: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/notecards",
  notFound: () => {
    throw new Error("not found");
  },
}));

const { BackToPiece, InboxNotes, Notecards, NoteScreen, NoteSkeleton } =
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

describe("InboxNotes", () => {
  it("lists what is waiting in the inbox", async () => {
    fake = fakeSupabase({ notes: { data: [{ ...row, kind: null }] } });
    render(await InboxNotes());

    expect(
      within(screen.getByRole("list", { name: "Notes" })).getByText(
        "Why drafts stall",
      ),
    ).toBeTruthy();
    expect(fake.callsTo("notes", "eq")[0].args).toEqual(["in_inbox", true]);
  });
});

describe("Notecards", () => {
  it("reads the filters from the URL, ignoring ones that make no sense", async () => {
    fake = fakeSupabase({ notes: { data: [] }, tags: { data: [] } });
    render(
      await Notecards({
        searchParams: Promise.resolve({ kind: "rant", tag: "nope", q: "  " }),
      }),
    );

    expect(fake.callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["in_inbox", false],
    ]);
    expect(screen.getByText(/No notecards yet/)).toBeTruthy();
  });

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

  it("filters by kind, tag and search, and says when nothing matches", async () => {
    fake = fakeSupabase({
      notes: { data: [] },
      tags: { data: [{ id: tagId, name: "paper" }] },
    });
    render(
      await Notecards({
        searchParams: Promise.resolve({
          kind: "quote",
          tag: tagId,
          q: "train",
        }),
      }),
    );

    expect(fake.callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["in_inbox", false],
      ["kind", "quote"],
      ["tagged.tag_id", tagId],
    ]);
    expect(screen.getByText("No notes match.")).toBeTruthy();
    expect(
      screen.getByRole("combobox", { name: "Filter by tag" }).textContent,
    ).toContain("paper");
  });
});

describe("NoteScreen", () => {
  it("opens the note with its date and tags", async () => {
    fake = fakeSupabase({
      notes: {
        data: {
          ...row,
          source: null,
          body: "Is it the claim?",
          in_inbox: false,
          tags: [{ tags: { id: tagId, name: "paper" } }],
        },
      },
      tags: { data: [{ id: tagId, name: "paper" }] },
      note_links: { data: [] },
    });
    render(await NoteScreen({ params: Promise.resolve({ id: noteId }) }));

    expect(
      screen.getByRole("heading", { level: 1, name: "Why drafts stall" }),
    ).toBeTruthy();
    expect(screen.getByText("10 December 2026")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove paper" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete note" })).toBeTruthy();
  });

  it("ties the note back and shows its stepping stones", async () => {
    const claim = { id: "c1", title: "A claim is a bet" };
    const paper = { id: "p1", title: "Paper beats screens" };
    const self = { id: noteId, title: "Why drafts stall" };
    fake = fakeSupabase({
      notes: { data: { ...row, source: null, body: "", in_inbox: false } },
      tags: { data: [] },
      note_links: [
        {
          data: [
            {
              note_a: "c1",
              note_b: noteId,
              created_at: "2026-12-11T00:00:00Z",
              a: claim,
              b: self,
            },
          ],
        },
        {
          data: [
            {
              note_a: "c1",
              note_b: "p1",
              created_at: "2026-12-11T00:00:00Z",
              a: claim,
              b: paper,
            },
          ],
        },
      ],
    });
    render(await NoteScreen({ params: Promise.resolve({ id: noteId }) }));

    const tie = screen.getByRole("region", { name: "Tie it back" });
    expect(
      within(tie)
        .getByRole("link", { name: "A claim is a bet" })
        .getAttribute("href"),
    ).toBe("/notes/c1");
    const stones = screen.getByRole("region", { name: "Stepping stones" });
    expect(
      within(stones).getByRole("list", { name: "Linked to this note" })
        .textContent,
    ).toBe("A claim is a bet");
    expect(
      within(
        within(stones).getByRole("list", { name: "One step further" }),
      ).getByRole("link", {
        name: "Paper beats screens",
      }),
    ).toBeTruthy();
    expect(fake.callsTo("note_links", "or").map((call) => call.args)).toEqual([
      [`note_a.eq.${noteId},note_b.eq.${noteId}`],
      ["note_a.in.(c1),note_b.in.(c1)"],
    ]);
  });

  it("leads back to the piece it was opened from", async () => {
    const pieceId = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
    fake = fakeSupabase({
      pieces: { data: { id: pieceId, claim: "Think on paper first" } },
    });
    render(
      await BackToPiece({
        searchParams: Promise.resolve({ piece: pieceId.toUpperCase() }),
      }),
    );

    expect(
      screen
        .getByRole("link", { name: "Back to the piece" })
        .getAttribute("href"),
    ).toBe(`/pieces/${pieceId}`);
    expect(screen.getByText("Think on paper first")).toBeTruthy();
  });

  it("leads back to the gather step, with its ticked tags, when the note was opened from there", async () => {
    const gatherPiece = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
    fake = fakeSupabase({
      pieces: { data: { id: gatherPiece, claim: "" } },
    });
    render(
      await BackToPiece({
        searchParams: Promise.resolve({ piece: gatherPiece, step: "gather", tag: [tagId, "nope"] }),
      }),
    );
    expect(
      screen
        .getByRole("link", { name: "Back to the piece" })
        .getAttribute("href"),
    ).toBe(`/pieces/${gatherPiece}/gather?tag=${tagId}`);
  });

  it("leads back to the board when the note was opened from Arrange", async () => {
    const boardPiece = "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";
    fake = fakeSupabase({
      pieces: { data: { id: boardPiece, claim: "" } },
    });
    render(await BackToPiece({ searchParams: Promise.resolve({ piece: boardPiece, step: "arrange" }) }));
    expect(screen.getByRole("link", { name: "Back to the piece" }).getAttribute("href")).toBe(
      `/pieces/${boardPiece}/arrange`,
    );
  });

  it("leads back to the page when the note was opened from Write", async () => {
    const writePiece = "1c2d3e4f-5061-4b7c-9d8e-0f1a2b3c4d5e";
    fake = fakeSupabase({
      pieces: { data: { id: writePiece, claim: "" } },
    });
    render(await BackToPiece({ searchParams: Promise.resolve({ piece: writePiece, step: "write" }) }));
    expect(screen.getByRole("link", { name: "Back to the piece" }).getAttribute("href")).toBe(
      `/pieces/${writePiece}/write`,
    );
  });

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

  it("is not found for a bad id or a note the writer cannot see", async () => {
    await expect(
      NoteScreen({ params: Promise.resolve({ id: "nope" }) }),
    ).rejects.toThrow("not found");

    fake = fakeSupabase({
      notes: { data: null },
      tags: { data: [] },
      note_links: { data: [] },
    });
    await expect(
      NoteScreen({ params: Promise.resolve({ id: noteId }) }),
    ).rejects.toThrow("not found");
  });

  it("has a quiet placeholder while loading", () => {
    const { container } = render(<NoteSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(
      4,
    );
  });
});
