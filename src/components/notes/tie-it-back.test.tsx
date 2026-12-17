import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findNotesToLink = vi.fn();
const linkNotes = vi.fn();
const unlinkNotes = vi.fn();
vi.mock("@/lib/notes/actions", () => ({
  findNotesToLink: (...args: unknown[]) => findNotesToLink(...args),
  linkNotes: (...args: unknown[]) => linkNotes(...args),
  unlinkNotes: (...args: unknown[]) => unlinkNotes(...args),
}));

const { TieItBack } = await import("./tie-it-back");

const paper = { id: "p1", title: "Paper beats screens" };
const claim = { id: "c1", title: "A claim is a bet" };

beforeEach(() => {
  findNotesToLink.mockReset().mockResolvedValue({ notes: [paper] });
  linkNotes.mockReset().mockResolvedValue({});
  unlinkNotes.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

function renderTie(linked = [claim]) {
  render(<TieItBack noteId="n1" linked={linked} />);
  return screen.getByRole("combobox", { name: "Link a note" });
}

function type(input: HTMLElement, value: string) {
  input.focus();
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.change(input, { target: { value } });
}

function linkedTitles() {
  const list = screen.queryByRole("list", { name: "Linked notes" });
  return list ? within(list).getAllByRole("link").map((link) => link.textContent) : [];
}

describe("TieItBack", () => {
  it("lists the linked notes, each opening its note, and no list when there are none", () => {
    renderTie();
    expect(screen.getByRole("heading", { name: "Tie it back" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "A claim is a bet" }).getAttribute("href")).toBe("/notes/c1");
    cleanup();

    renderTie([]);
    expect(screen.queryByRole("list", { name: "Linked notes" })).toBeNull();
  });

  it("searches the writer's notes as they type and links the one picked", async () => {
    const input = renderTie();
    type(input, "paper");

    await waitFor(() => expect(findNotesToLink).toHaveBeenCalledWith("n1", "paper"));
    const option = await screen.findByRole("option", { name: "Paper beats screens" });
    fireEvent.click(option);

    await waitFor(() => expect(linkNotes).toHaveBeenCalledWith("n1", "p1"));
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("shows a picked note as linked before the server answers", async () => {
    linkNotes.mockReturnValue(new Promise(() => {}));
    const input = renderTie();
    type(input, "paper");
    fireEvent.click(await screen.findByRole("option", { name: "Paper beats screens" }));
    expect(linkedTitles()).toContain("Paper beats screens");
  });

  it("says when nothing matches, and asks for words before searching", async () => {
    findNotesToLink.mockResolvedValue({ notes: [] });
    const input = renderTie();
    type(input, "zzz");
    expect(await screen.findByText("No other notes match.")).toBeTruthy();

    type(input, "  ");
    expect(await screen.findByText("Type a few words of a note.")).toBeTruthy();
  });

  it("says when the search fails, rather than that nothing matches", async () => {
    findNotesToLink.mockRejectedValue(new Error("down"));
    const input = renderTie();
    type(input, "paper");
    expect(await screen.findByText("The search didn't work. Try again.")).toBeTruthy();
  });

  it("does not search again, or wait, for a space typed after the words", async () => {
    findNotesToLink.mockResolvedValue({ notes: [] });
    const input = renderTie();
    type(input, "zzz");
    expect(await screen.findByText("No other notes match.")).toBeTruthy();
    fireEvent.change(input, { target: { value: "zzz " } });
    expect(screen.getByText("No other notes match.")).toBeTruthy();
    expect(findNotesToLink).toHaveBeenCalledTimes(1);
  });

  it("unlinks a note only from its own button", async () => {
    renderTie();
    fireEvent.click(screen.getByRole("button", { name: "Unlink A claim is a bet" }));
    await waitFor(() => expect(unlinkNotes).toHaveBeenCalledWith("n1", "c1"));
  });

  it("never unlinks on Escape, Backspace or leaving the field", async () => {
    const input = renderTie();
    input.focus();
    for (const key of ["Escape", "Backspace", "Escape", "Backspace"]) fireEvent.keyDown(input, { key });
    type(input, "pa");
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.blur(input);

    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(unlinkNotes).not.toHaveBeenCalled();
    expect(linkNotes).not.toHaveBeenCalled();
    expect(linkedTitles()).toEqual(["A claim is a bet"]);
  });

  it("says so when a link does not save", async () => {
    unlinkNotes.mockResolvedValue({ error: "That didn't save. Try again." });
    renderTie();
    fireEvent.click(screen.getByRole("button", { name: "Unlink A claim is a bet" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
  });
});
