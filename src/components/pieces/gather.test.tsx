import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Status } from "@/components/shell/bar-status";
import type { TagCount, TaggedNote } from "@/lib/pieces/queries";

const gatherNote = vi.fn();
const removeGatheredNote = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({
  gatherNote: (...args: unknown[]) => gatherNote(...args),
  removeGatheredNote: (...args: unknown[]) => removeGatheredNote(...args),
  findNotes: async () => ({ notes: [] }),
  noteLines: async () => ({}),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
// What Gather says goes to the bar, which is not on this page: the last thing said is kept here.
const said = vi.hoisted(() => ({ status: null as Status | null }));
vi.mock("@/components/shell/bar-status", () => ({
  showStatus: (status: Status | null) => {
    said.status = status;
  },
  focusUndo: () => false,
}));

const { showPanel } = await import("@/components/shell/side-panel");
const { essayPanels } = await import("./essay-bar");
const { Gather } = await import("./gather");
const { gatherHref, noteFromPiece } = await import("./gathered-notes");

const tags: TagCount[] = [{ id: "t1", name: "craft", noteCount: 1 }];
const writing: TaggedNote = { id: "n1", title: "Writing is thinking", kind: "idea", tagIds: ["t1"] };
const piece = { ideas: [], sources: {}, centre: { id: "p1", title: "Think on paper first" }, farLinks: [] };

beforeEach(() => {
  gatherNote.mockReset().mockResolvedValue({});
  removeGatheredNote.mockReset().mockResolvedValue({});
  said.status = null;
});
afterEach(() => {
  act(() => showPanel(null));
  cleanup();
});

/** The page with nothing gathered, the finder open on the notes under the ticked tag. */
function open() {
  render(<Gather pieceId="p1" tags={tags} ticked={["t1"]} tagged={[writing]} gathered={[]} {...piece} />);
  act(() => showPanel(essayPanels.finder));
  return within(screen.getByRole("dialog"));
}
// The page behind the open finder is hidden from a screen reader, so its list is asked for as hidden.
const gathered = () => screen.queryByRole("link", { name: /Writing is thinking/, hidden: true });

describe("gatherHref and noteFromPiece", () => {
  it("put each ticked tag in the address, and the way back in a note's", () => {
    expect(gatherHref("p1", [])).toBe("/pieces/p1/gather");
    expect(gatherHref("p1", ["t1", "t2"])).toBe("/pieces/p1/gather?tag=t1&tag=t2");
    expect(noteFromPiece("n1", "p1")).toBe("/notes/n1?piece=p1");
    expect(noteFromPiece("n1", "p1", ["t1"])).toBe("/notes/n1?piece=p1&step=gather&tag=t1");
  });
});

describe("Gather", () => {
  it("puts things back and says so when a save fails", async () => {
    gatherNote.mockResolvedValue({ error: "That didn't save. Try again." });
    const finder = open();

    fireEvent.click(finder.getByRole("button", { name: "Add Writing is thinking" }));
    await waitFor(() => expect(said.status).toEqual({ message: "That didn't save. Try again.", tone: "error" }));
    expect(await finder.findByRole("button", { name: "Add Writing is thinking" })).toBeTruthy();
    expect(gathered()).toBeNull();
    expect(screen.getByText("Nothing gathered yet")).toBeTruthy();
  });

  it("keeps a note added while offline on screen, says it is retrying, and saves it once the network is back", async () => {
    vi.useFakeTimers();
    try {
      gatherNote.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({});
      const finder = open();
      fireEvent.click(finder.getByRole("button", { name: "Add Writing is thinking" }));
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(said.status).toEqual({ message: "Not saved yet. Retrying." });
      expect(finder.getByRole("button", { name: "Remove Writing is thinking" }).textContent).toContain("Added");
      expect(gathered()).toBeTruthy();

      await act(async () => vi.advanceTimersByTimeAsync(2000));
      expect(gatherNote).toHaveBeenCalledTimes(2);
      expect(gatherNote).toHaveBeenLastCalledWith("p1", "n1");
      expect(said.status).toBeNull();
      expect(gathered()).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});
