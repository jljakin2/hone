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
  it("lists the writer's tags with their counts, and ticking one lists the notes under it at once", () => {
    render(<Gather pieceId="p1" tags={tags} ticked={[]} tagged={[paper, writing]} gathered={[]} {...piece} />);

    const craft = region("Tags").getByRole("checkbox", { name: "craft 2 notes" });
    const habits = () => region("Tags").getByRole("checkbox", { name: "habits 1 note" });
    expect(region("Tags").getByRole("checkbox", { name: "habits 1 note" })).toBeTruthy();
    expect(screen.getByText("Tick a tag to see the notes under it.")).toBeTruthy();
    expect(screen.getByText("Nothing gathered yet.")).toBeTruthy();
    expect(screen.getByText("Add a note and the stones appear around the piece.")).toBeTruthy();

    fireEvent.click(habits());
    expect(replace).toHaveBeenLastCalledWith(null, "", "/pieces/p1/gather?tag=t2");
    const under = () => within(screen.getByRole("list", { name: "Under the ticked tags" }));
    expect(under().getAllByRole("link").map((link) => link.textContent)).toEqual(["Writing is thinkingIdea"]);
    // Nothing is disabled while the ticks change.
    expect(under().getByRole("button", { name: "Add Writing is thinking" }).hasAttribute("disabled")).toBe(false);

    fireEvent.click(craft);
    expect(replace).toHaveBeenLastCalledWith(null, "", "/pieces/p1/gather?tag=t2&tag=t1");
    expect(under().getAllByRole("link")).toHaveLength(2);
  });

  it("unticks a ticked tag", () => {
    render(<Gather pieceId="p1" tags={tags} ticked={["t1", "t2"]} tagged={[paper]} gathered={[]} {...piece} />);
    fireEvent.click(region("Tags").getByRole("checkbox", { name: "craft 2 notes" }));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/pieces/p1/gather?tag=t2");
    expect(screen.getByText("No notes under these tags.")).toBeTruthy();
  });

  it("unticking a tag takes its notes off the list at once, so none can be added on the way out", async () => {
    render(<Gather pieceId="p1" tags={tags} ticked={["t1"]} tagged={[paper, writing]} gathered={[]} {...piece} />);
    const under = () => within(screen.getByRole("list", { name: "Under the ticked tags" }));
    expect(under().getByRole("button", { name: "Add Paper beats screens" })).toBeTruthy();

    fireEvent.click(region("Tags").getByRole("checkbox", { name: "habits 1 note" }));
    fireEvent.click(region("Tags").getByRole("checkbox", { name: "craft 2 notes" }));
    expect(under().queryByRole("button", { name: "Add Paper beats screens" })).toBeNull();
    const kept = under().getByRole("button", { name: "Add Writing is thinking" }) as HTMLButtonElement;
    expect(kept.disabled).toBe(false);
    fireEvent.click(kept);
    await waitFor(() => expect(gatherNote).toHaveBeenCalledWith("p1", "n1"));
    expect(gatherNote).toHaveBeenCalledTimes(1);
  });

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

  it("adds any note found by title, leaving out what is already gathered", async () => {
    findNotes.mockResolvedValue({ notes: [writing, paper] });
    render(<Gather pieceId="p1" tags={tags} ticked={[]} tagged={[]} gathered={[writing]} {...piece} />);

    const input = screen.getByRole("combobox", { name: "Add a note by title" });
    input.focus();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.change(input, { target: { value: "s" } });
    fireEvent.click(await screen.findByRole("option", { name: "Paper beats screens" }));
    expect(screen.queryByRole("option", { name: "Writing is thinking" })).toBeNull();
    await waitFor(() => expect(gatherNote).toHaveBeenCalledWith("p1", "n2"));

    expect(findNotes).toHaveBeenCalledWith("s", ["n1"]);

    findNotes.mockResolvedValue({ notes: [], leftOut: true });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.change(input, { target: { value: "writing" } });
    expect(await screen.findByText("Already gathered.")).toBeTruthy();
  });

  it("draws the stones around the piece and moves them as soon as a note is added", async () => {
    let finish: (value: object) => void = () => {};
    gatherNote.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(
      <Gather
        pieceId="p1"
        tags={[]}
        ticked={[]}
        tagged={[]}
        gathered={[writing]}
        centre={piece.centre}
        farLinks={[{ from: "n1", to: { id: "n9", title: "A claim is a bet" } }]}
      />,
    );

    const map = region("Stepping stones");
    expect(map.getByText("Think on paper first")).toBeTruthy();
    expect(map.getByRole("link", { name: "Writing is thinking" }).getAttribute("href")).toBe(
      "/notes/n1?piece=p1&step=gather",
    );
    expect(map.getByRole("link", { name: "A claim is a bet" }).getAttribute("href")).toBe(
      "/notes/n9?piece=p1&step=gather",
    );
    expect(screen.getByText("No tags yet. Tag a note and it shows here.")).toBeTruthy();

    findNotes.mockResolvedValue({ notes: [paper] });
    const input = screen.getByRole("combobox", { name: "Add a note by title" });
    input.focus();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.change(input, { target: { value: "paper" } });
    fireEvent.click(await screen.findByRole("option", { name: "Paper beats screens" }));
    const near = map.getByRole("list", { name: "Gathered for this piece" });
    // The near stones; the one a step further hangs under its own.
    const nearStones = () => [...near.querySelectorAll(":scope > li > a")].map((link) => link.textContent);
    await waitFor(() => expect(nearStones()).toEqual([
      "Paper beats screens",
      "Writing is thinking",
    ]));
    await act(async () => finish({}));
  });
});
