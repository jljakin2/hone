import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BoardArrow } from "@/lib/pieces/board-order";
import type { BoardCard } from "@/lib/pieces/queries";
import { itemKey, type WriteItem } from "@/lib/pieces/write-points";

vi.mock("@/lib/pieces/write-actions", () => ({ saveParagraph: async () => ({}) }));

const { Write } = await import("./write");

afterEach(cleanup);

const pieceId = "p1";
const stall: WriteItem = { kind: "idea", id: "i1", text: "Open with the stall", noteKind: null };
const paper: WriteItem = { kind: "note", id: "n1", text: "Paper beats screens", noteKind: "story" };
const habit: WriteItem = { kind: "idea", id: "i2", text: "Close on the habit", noteKind: null };

function paragraphsFor(items: WriteItem[]) {
  return Object.fromEntries(
    items.map((item) => [
      itemKey(item),
      {
        place: { id: `g-${item.id}`, ideaId: item.kind === "idea" ? item.id : null, noteId: item.kind === "note" ? item.id : null },
        revision: 0,
        paragraph: { placed: [], taken: [] },
      },
    ]),
  );
}

function card(id: string, item: WriteItem, y: number): BoardCard {
  return { id, ideaId: item.kind === "idea" ? item.id : null, noteId: item.kind === "note" ? item.id : null, x: 0, y };
}

function setup(cards: BoardCard[], arrows: BoardArrow[], gone = false, items = [stall, paper, habit]) {
  render(
    <Write
      pieceId={pieceId}
      items={items}
      cards={cards}
      arrows={arrows}
      paragraphs={paragraphsFor(items)}
      gone={gone ? [{ place: { id: "g-gone", ideaId: null, noteId: null }, revision: 2, paragraph: { placed: [], taken: [] } }] : []}
      noteBodies={{ n1: "In the margin." }}
    />,
  );
}

describe("Write", () => {
  it("puts the cursor in a point's paragraph from the list of points", () => {
    setup([card("c1", stall, 0), card("c2", habit, 100)], [{ id: "a1", from: "c1", to: "c2" }]);
    const outline = screen.getByRole("complementary", { name: "Points" });
    fireEvent.click(within(outline).getByRole("link", { name: /Close on the habit/ }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Close on the habit/ }));
  });

  it("says how to set an order when there is none, and keeps words whose card is gone", () => {
    setup([], [], true);
    expect(screen.queryByRole("region", { name: "The page" })).toBeNull();
    expect(screen.getAllByText(/No order yet/)).toHaveLength(2);
    const apart = screen.getByRole("region", { name: "Not in the order" });
    expect(within(apart).getAllByRole("group", { name: /In the tray/ })).toHaveLength(3);
    const gone = screen.getByRole("region", { name: "Written under a card that's gone" });
    expect(within(gone).getByRole("textbox", { name: "Paragraph 1" })).toBeTruthy();
  });

  it("shows what the arrows leave unsettled", () => {
    setup([card("c1", stall, 0), card("c2", paper, 100), card("c3", habit, 200)], [
      { id: "a1", from: "c1", to: "c2" },
      { id: "a2", from: "c1", to: "c3" },
    ]);
    expect(screen.getAllByRole("list", { name: "Not set by your arrows" })[0].textContent).toContain("points to 2 cards");
  });
});
