import { describe, expect, it, vi } from "vitest";

const getNoteTitle = vi.fn();
vi.mock("@/lib/notes/queries", () => ({ getNoteTitle }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/components/notes/note-frame", () => ({ NoteFrame: () => null }));
vi.mock("@/components/notes/screens", () => ({
  BackToPiece: () => null,
  NoteScreen: () => null,
}));

const { generateMetadata } = await import("./page");

const id = "0b6f4b5e-6a3b-4c1e-9a54-1f2d3c4b5a69";
const titleFor = async (raw: string) =>
  (await generateMetadata({ params: Promise.resolve({ id: raw }), searchParams: Promise.resolve({}) })).title;

describe("a note's tab", () => {
  it("names the note", async () => {
    getNoteTitle.mockResolvedValueOnce("Paper beats screens");
    expect(await titleFor(id)).toBe("Paper beats screens · Hone");
  });

  it("reads Untitled note, and still opens the page, when the title cannot be read", async () => {
    getNoteTitle.mockRejectedValueOnce(new Error("timeout"));
    expect(await titleFor(id)).toBe("Untitled note · Hone");
    getNoteTitle.mockResolvedValueOnce(null);
    expect(await titleFor(id)).toBe("Untitled note · Hone");
    expect(await titleFor("not-a-note")).toBe("Untitled note · Hone");
  });
});
