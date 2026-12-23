import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ArrangeTray, trayDragType } from "./arrange-tray";
import type { ArrangeItem } from "./board-card";

afterEach(cleanup);

const idea: ArrangeItem = { kind: "idea", id: "i1", text: "Writing is thinking" };

function tray() {
  return within(screen.getByRole("region", { name: "Tray" }));
}

describe("ArrangeTray", () => {
  it("carries the item when dragged onto the board", () => {
    render(<ArrangeTray items={[idea]} placed={0} onPlace={vi.fn()} />);
    const setData = vi.fn();
    const dataTransfer = { setData, effectAllowed: "" };
    fireEvent.dragStart(tray().getByRole("listitem"), { dataTransfer });
    expect(setData).toHaveBeenCalledWith(trayDragType, "idea:i1");
    expect(dataTransfer.effectAllowed).toBe("move");
  });

  it("never holds a place button back while another card is being saved", () => {
    render(<ArrangeTray items={[idea]} placed={0} onPlace={vi.fn()} />);
    expect(tray().getByRole("button", { name: "Place Writing is thinking on the board" }).hasAttribute("disabled")).toBe(false);
  });
});
