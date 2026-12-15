import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const startPiece = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({ startPiece: (...args: unknown[]) => startPiece(...args) }));

const { NewPieceForm } = await import("./new-piece-form");

beforeEach(() => {
  startPiece.mockReset().mockResolvedValue({ error: "That didn't save. Try again." });
});
afterEach(cleanup);

describe("NewPieceForm", () => {
  it("starts the piece on Enter, with the claim on one line, and keeps it when that fails", async () => {
    render(<NewPieceForm />);
    const field = screen.getByRole("textbox", { name: "Claim" }) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Writing is\nthinking" } });
    expect(field.value).toBe("Writing is thinking");

    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(startPiece).toHaveBeenCalled());
    expect((startPiece.mock.calls[0][1] as FormData).get("claim")).toBe("Writing is thinking");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(field.value).toBe("Writing is thinking");
  });

  it("starts with an empty claim from the button", async () => {
    render(<NewPieceForm />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(startPiece).toHaveBeenCalled());
    expect((startPiece.mock.calls[0][1] as FormData).get("claim")).toBe("");
  });

  it("lets other keys type as usual", () => {
    render(<NewPieceForm />);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Claim" }), { key: "a" });
    expect(startPiece).not.toHaveBeenCalled();
  });
});
