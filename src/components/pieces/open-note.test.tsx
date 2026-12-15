import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const findNotes = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({ findNotes: (...args: unknown[]) => findNotes(...args) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const { OpenNote } = await import("./open-note");

beforeEach(() => {
  findNotes.mockReset().mockResolvedValue({ notes: [{ id: "n1", title: "Paper beats screens" }] });
  push.mockReset();
});
afterEach(cleanup);

function field() {
  return screen.getByRole("combobox", { name: "Open a note" });
}

function type(input: HTMLElement, value: string) {
  input.focus();
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.change(input, { target: { value } });
}

describe("OpenNote", () => {
  it("finds a note by title and opens it with the way back to the piece", async () => {
    render(<OpenNote pieceId="p1" />);
    type(field(), "paper");
    await waitFor(() => expect(findNotes).toHaveBeenCalledWith("paper", []));
    fireEvent.click(await screen.findByRole("option", { name: "Paper beats screens" }));
    expect(push).toHaveBeenCalledWith("/notes/n1?piece=p1");
  });

  it("asks for words, then says when nothing matches or the search fails", async () => {
    render(<OpenNote pieceId="p1" />);
    const input = field();
    type(input, " ");
    expect(await screen.findByText("Type a few words of a note's title.")).toBeTruthy();

    findNotes.mockResolvedValue({ notes: [] });
    type(input, "zzz");
    expect(await screen.findByText("No notes match.")).toBeTruthy();

    findNotes.mockRejectedValue(new Error("down"));
    type(input, "yyy");
    expect(await screen.findByText("The search didn't work. Try again.")).toBeTruthy();
  });
});
