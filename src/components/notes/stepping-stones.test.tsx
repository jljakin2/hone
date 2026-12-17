import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { layoutStones } from "@/lib/notes/stones";

const startPieceFromNotes = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({
  startPieceFromNotes: (...args: unknown[]) => startPieceFromNotes(...args),
}));

const { SteppingStones } = await import("./stepping-stones");

beforeEach(() => {
  startPieceFromNotes.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

const centre = { id: "c", title: "Writing is thinking" };
const note = (id: string, title = `Note ${id}`) => ({ id, title });

describe("SteppingStones", () => {
  it("says how to start when the note has no links", () => {
    render(<SteppingStones stones={layoutStones(centre, [], [])} />);
    expect(screen.getByText(/No stepping stones yet/)).toBeTruthy();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("draws this note in the middle and every stone around it with its title, joined by solid and dashed lines", () => {
    const { container } = render(
      <SteppingStones
        stones={layoutStones(centre, [note("a", "Drafts stall")], [{ from: "a", to: note("x", "A claim is a bet") }])}
      />,
    );

    expect(screen.getByText("Writing is thinking")).toBeTruthy();
    const near = screen.getByRole("list", { name: "Linked to this note" });
    expect(within(near).getByRole("link", { name: "Drafts stall" }).getAttribute("href")).toBe("/notes/a");
    // The outer ring is labelled, and its stones carry their titles too.
    const far = screen.getByRole("list", { name: "One step further out" });
    const stone = within(far).getByRole("link", { name: "A claim is a bet" });
    expect(stone.getAttribute("href")).toBe("/notes/x");
    expect(stone.textContent).toBe("A claim is a bet");
    // A solid line to the near stone, a dashed one on to the far stone.
    const lines = [...container.querySelectorAll("svg path")];
    expect(lines.map((line) => [line.getAttribute("data-to"), line.hasAttribute("stroke-dasharray")])).toEqual([
      ["a", false],
      ["x", true],
    ]);
    // A key says what the two lines mean.
    expect(screen.getByText("Linked")).toBeTruthy();
    expect(screen.getByText("One step further")).toBeTruthy();
  });

  it("cuts a title too long for three lines there, and still names it in full", () => {
    const tooLong = "A title so long that no stone could ever hold it on three lines, however the map is drawn, and then some";
    render(<SteppingStones stones={layoutStones(centre, [note("a", tooLong)], [])} />);
    const stone = screen.getByRole("link", { name: tooLong });
    const label = stone.querySelector("[data-stone-label]")!;
    expect(label.textContent).toBe(tooLong);
    expect(label.className).toContain("line-clamp-3");
  });

  it("breaks an unbroken title anywhere, on the stone and in its tooltip, so no letter is lost", async () => {
    const unbroken = "https://example.com/essays/writing-is-thinking-twice";
    render(<SteppingStones stones={layoutStones(centre, [note("a", unbroken)], [])} />);
    const stone = screen.getByRole("link", { name: unbroken });
    expect(stone.querySelector("[data-stone-label]")!.className).toContain("wrap-anywhere");
    fireEvent.focus(stone);
    const tip = await waitFor(() => {
      const shown = document.querySelector('[data-slot="tooltip-content"]');
      if (!shown) throw new Error("no tooltip yet");
      return shown;
    });
    expect(tip.textContent).toBe(unbroken);
    expect(tip.className).toContain("wrap-anywhere");
  });

  it("counts the stones left off", () => {
    const linked = Array.from({ length: 7 }, (_, i) => note(`n${i}`));
    const farLinks = Array.from({ length: 13 }, (_, i) => ({ from: `n${i % 6}`, to: note(`f${i}`) }));
    render(<SteppingStones stones={layoutStones(centre, linked, farLinks)} />);

    expect(screen.getByText("+1 more linked note")).toBeTruthy();
    expect(screen.getByText("+1 more one step further")).toBeTruthy();
  });
});

describe("picking two stones", () => {
  const stones = () =>
    layoutStones(centre, [note("a", "Drafts stall"), note("b", "Paper first")], [{ from: "a", to: note("x", "A claim is a bet") }]);
  const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

  it("is not offered before the note has stones", () => {
    render(<SteppingStones stones={layoutStones(centre, [], [])} />);
    expect(screen.queryByRole("button", { name: "Pick two to start a piece" })).toBeNull();
  });

  it("turns the stones into toggles and starts a piece from the two picked", async () => {
    render(<SteppingStones stones={stones()} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick two to start a piece" }));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    const start = screen.getByRole("button", { name: "Start a piece from these" }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "This note: Writing is thinking" }));
    fireEvent.click(screen.getByRole("button", { name: "A claim is a bet" }));
    expect(pressed("This note: Writing is thinking")).toBe("true");
    expect(pressed("A claim is a bet")).toBe("true");
    expect(screen.getByText("2 of 2 picked")).toBeTruthy();
    // The rest wait until one is put back.
    expect((screen.getByRole("button", { name: "Drafts stall" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "A claim is a bet" }));
    expect(pressed("A claim is a bet")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Paper first" }));

    fireEvent.click(start);
    await waitFor(() => expect(startPieceFromNotes).toHaveBeenCalledWith(["c", "b"]));
  });

  it("says when the piece does not start", async () => {
    startPieceFromNotes.mockResolvedValue({ error: "That didn't save. Try again." });
    render(<SteppingStones stones={stones()} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick two to start a piece" }));
    fireEvent.click(screen.getByRole("button", { name: "Drafts stall" }));
    fireEvent.click(screen.getByRole("button", { name: "Paper first" }));
    fireEvent.click(screen.getByRole("button", { name: "Start a piece from these" }));
    expect((await screen.findByRole("alert")).textContent).toBe("That didn't save. Try again.");
  });

  it("stops picking on Escape or Cancel, with the stones opening notes again", () => {
    render(<SteppingStones stones={stones()} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick two to start a piece" }));
    const stone = screen.getByRole("button", { name: "Drafts stall" });
    fireEvent.click(stone);
    fireEvent.keyDown(stone, { key: "Escape" });
    expect(screen.getByRole("link", { name: "Drafts stall" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pick two to start a piece" }));

    fireEvent.click(screen.getByRole("button", { name: "Pick two to start a piece" }));
    // Nothing stays picked from before.
    expect(pressed("Drafts stall")).toBe("false");
    fireEvent.keyDown(screen.getByRole("button", { name: "Drafts stall" }), { key: "a" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });
});
