import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("shows the piece's steps at once while it starts, never holds Start back, and starts it once", async () => {
    let finish: (value: { error?: string }) => void = () => {};
    startPiece.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<NewPieceForm />);
    const start = screen.getByRole("button", { name: "Start" }) as HTMLButtonElement;
    fireEvent.click(start);

    const steps = await screen.findByRole("navigation", { name: "Steps" });
    expect(steps.querySelector('[aria-current="step"]')?.textContent).toBe("Ideas");
    expect(steps.querySelector("a")).toBeNull();
    expect(start.disabled).toBe(false);
    fireEvent.click(start);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Claim" }), { key: "Enter" });
    expect(startPiece).toHaveBeenCalledTimes(1);

    finish({ error: "That didn't save. Try again." });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Steps" })).toBeNull();
  });

  it("keeps the claim and the steps on screen while offline, says it is retrying, and starts the same piece once the network is back", async () => {
    vi.useFakeTimers();
    try {
      startPiece.mockReset().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce({});
      render(<NewPieceForm />);
      const field = screen.getByRole("textbox", { name: "Claim" }) as HTMLTextAreaElement;
      fireEvent.change(field, { target: { value: "Writing is thinking" } });
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      await act(async () => vi.advanceTimersByTimeAsync(0));

      expect(screen.getByRole("status").textContent).toBe("Not saved yet. Retrying.");
      expect(screen.getByRole("navigation", { name: "Steps" })).toBeTruthy();
      expect(field.value).toBe("Writing is thinking");
      expect(screen.queryByRole("alert")).toBeNull();
      const sent = startPiece.mock.calls[0][1] as FormData;
      expect(sent.get("id")).toMatch(/^[0-9a-f-]{36}$/);

      await act(async () => vi.advanceTimersByTimeAsync(2000));
      expect(startPiece).toHaveBeenCalledTimes(2);
      // The same piece, so a start that landed before its answer was lost is not made twice.
      expect((startPiece.mock.calls[1][1] as FormData).get("id")).toBe(sent.get("id"));
      expect((startPiece.mock.calls[1][1] as FormData).get("claim")).toBe("Writing is thinking");
      expect(screen.getByRole("status").textContent).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops sending a start that is retrying once the writer has left, so it never takes them back to it", async () => {
    vi.useFakeTimers();
    try {
      startPiece.mockReset().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({});
      const { unmount } = render(<NewPieceForm />);
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(startPiece).toHaveBeenCalledTimes(1);

      unmount();
      await act(async () => vi.advanceTimersByTimeAsync(30_000));
      expect(startPiece).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets other keys type as usual", () => {
    render(<NewPieceForm />);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Claim" }), { key: "a" });
    expect(startPiece).not.toHaveBeenCalled();
  });
});
