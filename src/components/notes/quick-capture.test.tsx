import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const captureNote = vi.fn();
vi.mock("@/lib/notes/actions", () => ({ captureNote: (...args: unknown[]) => captureNote(...args) }));

const { QuickCapture } = await import("./quick-capture");

afterEach(cleanup);

describe("QuickCapture", () => {
  it("sends the line to the inbox", async () => {
    captureNote.mockResolvedValue({});
    render(<QuickCapture />);

    fireEvent.change(screen.getByLabelText("Jot a note"), { target: { value: "Ask Ana" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to inbox" }));

    await waitFor(() => expect(captureNote).toHaveBeenCalled());
    const formData = captureNote.mock.calls[0][1] as FormData;
    expect(formData.get("title")).toBe("Ask Ana");
  });

  it("shows what went wrong", async () => {
    captureNote.mockResolvedValue({ error: "Write something first." });
    render(<QuickCapture />);

    fireEvent.change(screen.getByLabelText("Jot a note"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to inbox" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Write something first.");
    expect(screen.getByLabelText("Jot a note").getAttribute("aria-invalid")).toBe("true");
  });
});
