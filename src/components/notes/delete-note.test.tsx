import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DeleteNote } from "./delete-note";

afterEach(cleanup);

describe("DeleteNote", () => {
  it("asks before deleting", async () => {
    const action = vi.fn(async () => {});
    render(<DeleteNote title="Why drafts stall" action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/“Why drafts stall”/)).toBeTruthy();
    expect(action).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(action).toHaveBeenCalled());
  });
});
