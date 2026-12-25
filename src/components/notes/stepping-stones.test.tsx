import { cleanup, render, screen } from "@testing-library/react";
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

describe("SteppingStones", () => {
  it("says how to start when the note has no links", () => {
    render(<SteppingStones stones={layoutStones(centre, [], [])} />);
    expect(screen.getByText(/No stepping stones yet/)).toBeTruthy();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("is not offered before the note has stones", () => {
    render(<SteppingStones stones={layoutStones(centre, [], [])} />);
    expect(screen.queryByRole("button", { name: "Pick two to start an atomic essay" })).toBeNull();
  });
});
