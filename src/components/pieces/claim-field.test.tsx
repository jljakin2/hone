import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveClaim = vi.fn();
vi.mock("@/lib/pieces/actions", () => ({
  saveClaim: (...args: unknown[]) => saveClaim(...args),
}));

const { ClaimField } = await import("./claim-field");

beforeEach(() => {
  saveClaim.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

function field() {
  return screen.getByRole("textbox", { name: "Claim" }) as HTMLTextAreaElement;
}

describe("ClaimField", () => {
  it("saves a changed claim on Enter, on one line, and says so", async () => {
    render(<ClaimField pieceId="p1" claim="A first guess" />);
    fireEvent.change(field(), { target: { value: "A sharper\nguess" } });
    expect(field().value).toBe("A sharper guess");

    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.blur(field());
    await waitFor(() => expect(saveClaim).toHaveBeenCalledWith("p1", "A sharper guess"));
    expect(await screen.findByText("Saved")).toBeTruthy();
  });

  it("does not save when the writer only passes through the field", () => {
    render(<ClaimField pieceId="p1" claim="A first guess" />);
    fireEvent.focus(field());
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.blur(field());
    expect(saveClaim).not.toHaveBeenCalled();
  });

  it("saves a claim changed back to what the page showed, which may be out of date", async () => {
    // The page can show a claim from before a save that had not landed yet.
    render(<ClaimField pieceId="p1" claim="What it was" />);
    fireEvent.change(field(), { target: { value: "What it was, again" } });
    fireEvent.change(field(), { target: { value: "What it was" } });
    fireEvent.blur(field());
    await waitFor(() => expect(saveClaim).toHaveBeenCalledWith("p1", "What it was"));
    expect(await screen.findByText("Saved")).toBeTruthy();

    // Once the server has it, leaving the field again saves nothing more.
    fireEvent.focus(field());
    fireEvent.blur(field());
    fireEvent.change(field(), { target: { value: "What it was " } });
    fireEvent.blur(field());
    expect(saveClaim).toHaveBeenCalledTimes(1);
  });

  it("keeps what was typed and says when saving fails", async () => {
    saveClaim.mockResolvedValue({ error: "That didn't save. Try again." });
    render(<ClaimField pieceId="p1" claim="" />);
    fireEvent.change(field(), { target: { value: "A guess" } });
    fireEvent.blur(field());

    expect(await screen.findByText("That didn't save. Try again.")).toBeTruthy();
    expect(field().value).toBe("A guess");
    // Typing again clears the message.
    fireEvent.change(field(), { target: { value: "A guess!" } });
    expect(screen.queryByText("That didn't save. Try again.")).toBeNull();
  });
});
