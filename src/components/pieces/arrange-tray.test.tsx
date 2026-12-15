import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ArrangeTray, trayDragType } from "./arrange-tray";
import type { ArrangeItem } from "./board-card";

afterEach(cleanup);

const idea: ArrangeItem = { kind: "idea", id: "i1", text: "Writing is thinking" };
const note: ArrangeItem = { kind: "note", id: "n1", text: "Paper beats screens", noteKind: "story" };

function tray() {
  return within(screen.getByRole("region", { name: "Tray" }));
}

describe("ArrangeTray", () => {
  it("lists each idea and note with what it is, and places one with its button", () => {
    const onPlace = vi.fn();
    render(<ArrangeTray items={[idea, note]} placed={0} busy={false} onPlace={onPlace} />);

    expect(tray().getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "IdeaWriting is thinking",
      "Note · StoryPaper beats screens",
    ]);
    fireEvent.click(tray().getByRole("button", { name: "Place Paper beats screens on the board" }));
    expect(onPlace).toHaveBeenCalledWith(note);
  });

  it("carries the item when dragged onto the board", () => {
    render(<ArrangeTray items={[idea]} placed={0} busy={false} onPlace={vi.fn()} />);
    const setData = vi.fn();
    const dataTransfer = { setData, effectAllowed: "" };
    fireEvent.dragStart(tray().getByRole("listitem"), { dataTransfer });
    expect(setData).toHaveBeenCalledWith(trayDragType, "idea:i1");
    expect(dataTransfer.effectAllowed).toBe("move");
  });

  it("cannot place while a card is being placed", () => {
    render(<ArrangeTray items={[idea]} placed={0} busy onPlace={vi.fn()} />);
    expect(tray().getByRole("button", { name: "Place Writing is thinking on the board" }).hasAttribute("disabled")).toBe(true);
  });

  it("says why it is empty", () => {
    render(<ArrangeTray items={[]} placed={0} busy={false} onPlace={vi.fn()} />);
    expect(tray().getByText("Ideas and gathered notes wait here until they go on the board.")).toBeTruthy();
    cleanup();
    render(<ArrangeTray items={[]} placed={3} busy={false} onPlace={vi.fn()} />);
    expect(tray().getByText("Everything is on the board.")).toBeTruthy();
  });
});
