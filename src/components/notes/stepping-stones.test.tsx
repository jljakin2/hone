import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
});

describe("picking two stones", () => {
  it("is not offered before the note has stones", () => {
    render(<SteppingStones stones={layoutStones(centre, [], [])} />);
    expect(screen.queryByRole("button", { name: "Pick two to start an atomic essay" })).toBeNull();
  });
});
