import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TagCount, TaggedNote } from "@/lib/pieces/queries";

const gatherNote = vi.fn();
const removeGatheredNote = vi.fn();
const findNotes = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({
  gatherNote: (...args: unknown[]) => gatherNote(...args),
  removeGatheredNote: (...args: unknown[]) => removeGatheredNote(...args),
  findNotes: (...args: unknown[]) => findNotes(...args),
}));
const replace = vi.spyOn(window.history, "replaceState");

const { Gather } = await import("./gather");
const { gatherHref, noteFromPiece } = await import("./gathered-notes");

const tags: TagCount[] = [
  { id: "t1", name: "craft", noteCount: 2 },
  { id: "t2", name: "habits", noteCount: 1 },
];
const writing: TaggedNote = { id: "n1", title: "Writing is thinking", kind: "idea", tagIds: ["t1", "t2"] };
const paper: TaggedNote = { id: "n2", title: "Paper beats screens", kind: "story", tagIds: ["t1"] };
const piece = { centre: { id: "p1", title: "Think on paper first" }, farLinks: [] };

beforeEach(() => {
  gatherNote.mockReset().mockResolvedValue({});
  removeGatheredNote.mockReset().mockResolvedValue({});
  findNotes.mockReset().mockResolvedValue({ notes: [] });
  replace.mockClear();
});
afterEach(cleanup);

function region(name: string) {
  return within(screen.getByRole("region", { name: new RegExp(`^${name}`) }));
}

describe("gatherHref and noteFromPiece", () => {
  it("put each ticked tag in the address, and the way back in a note's", () => {
    expect(gatherHref("p1", [])).toBe("/pieces/p1/gather");
    expect(gatherHref("p1", ["t1", "t2"])).toBe("/pieces/p1/gather?tag=t1&tag=t2");
    expect(noteFromPiece("n1", "p1")).toBe("/notes/n1?piece=p1");
    expect(noteFromPiece("n1", "p1", ["t1"])).toBe("/notes/n1?piece=p1&step=gather&tag=t1");
  });
});

describe("Gather", () => {
  it("adds a note under a ticked tag, marks it added and lists it as gathered", async () => {
    let finish: (value: object) => void = () => {};
    gatherNote.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<Gather pieceId="p1" tags={tags} ticked={["t1"]} tagged={[paper, writing]} gathered={[]} {...piece} />);

    const under = within(screen.getByRole("list", { name: "Under the ticked tags" }));
    expect(under.getByRole("link", { name: /Paper beats screens/ }).getAttribute("href")).toBe(
      "/notes/n2?piece=p1&step=gather&tag=t1",
    );
    fireEvent.click(under.getByRole("button", { name: "Add Writing is thinking" }));

    await waitFor(() => expect(gatherNote).toHaveBeenCalledWith("p1", "n1"));
    // Shown at once, while the save is on its way; it cannot be added twice.
    await waitFor(() => expect(under.queryByRole("button", { name: "Add Writing is thinking" })).toBeNull());
    expect(under.getByText("Added")).toBeTruthy();
    expect(region("Gathered").getByRole("link", { name: /Writing is thinking/ })).toBeTruthy();
    await act(async () => finish({}));
  });

  it("puts things back and says so when a save fails", async () => {
    gatherNote.mockResolvedValue({ error: "That didn't save. Try again." });
    render(<Gather pieceId="p1" tags={tags} ticked={["t1"]} tagged={[writing]} gathered={[]} {...piece} />);

    fireEvent.click(screen.getByRole("button", { name: "Add Writing is thinking" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "That didn't save. Try again.");
    expect(await screen.findByRole("button", { name: "Add Writing is thinking" })).toBeTruthy();
    expect(screen.getByText("Nothing gathered yet.")).toBeTruthy();
  });

  it("keeps a note added while offline on screen, says it is retrying, and saves it once the network is back", async () => {
    vi.useFakeTimers();
    try {
      gatherNote.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({});
      render(<Gather pieceId="p1" tags={tags} ticked={["t1"]} tagged={[writing]} gathered={[]} {...piece} />);
      fireEvent.click(screen.getByRole("button", { name: "Add Writing is thinking" }));
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(region("Gathered").getByRole("status").textContent).toBe("Not saved yet. Retrying.");
      expect(screen.getByText("Added")).toBeTruthy();
      expect(region("Gathered").getByRole("link", { name: /Writing is thinking/ })).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();

      await act(async () => vi.advanceTimersByTimeAsync(2000));
      expect(gatherNote).toHaveBeenCalledTimes(2);
      expect(gatherNote).toHaveBeenLastCalledWith("p1", "n1");
      expect(region("Gathered").getByRole("status").textContent).toBe("");
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes a gathered note", async () => {
    let finish: (value: object) => void = () => {};
    removeGatheredNote.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(
      <Gather pieceId="p1" tags={tags} ticked={[]} tagged={[]} gathered={[writing, paper]} {...piece} />,
    );
    expect(screen.getByRole("heading", { name: "Gathered 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove Writing is thinking" }));
    await waitFor(() => expect(removeGatheredNote).toHaveBeenCalledWith("p1", "n1"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove Writing is thinking" })).toBeNull());
    await act(async () => finish({}));
  });
});
