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
  it("lists the points in the order the arrows set, with a paragraph under each and the current point's card beside", () => {
    setup([card("c1", stall, 0), card("c2", paper, 100), card("c3", habit, 200)], [
      { id: "a1", from: "c2", to: "c1" },
    ]);

    const page = screen.getByRole("region", { name: "The page" });
    const headings = within(page).getAllByRole("heading", { level: 3 }).map((one) => one.textContent);
    expect(headings).toEqual(["1: Paper beats screens", "2: Open with the stall"]);
    expect(within(page).getAllByRole("textbox")).toHaveLength(2);

    const outline = screen.getByRole("complementary", { name: "Points" });
    expect(within(outline).getAllByRole("link", { current: true })[0].textContent).toContain("Paper beats screens");

    const beside = screen.getByRole("complementary", { name: "This point" });
    const note = within(beside).getByRole("article", { name: "Note: Paper beats screens" });
    expect(note.textContent).toContain("In the margin.");
    expect(within(note).getByRole("link", { name: "Open the note" }).getAttribute("href")).toContain("step=write");

    // Writing under another point brings its card beside the page.
    fireEvent.focus(within(page).getByRole("textbox", { name: /Open with the stall/ }));
    expect(within(beside).getByRole("article", { name: "Idea: Open with the stall" })).toBeTruthy();

    // A card with no arrows is still there to write under, set apart.
    const apart = screen.getByRole("region", { name: "Not in the order" });
    expect(within(apart).getByRole("group", { name: /On the board, no arrows yet.*Close on the habit/ })).toBeTruthy();
  });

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

  it("says when there is nothing to write under yet", () => {
    setup([], [], false, []);
    expect(screen.getByRole("complementary", { name: "This point" }).textContent).toContain(
      "No ideas or notes in this piece yet.",
    );
  });

  it("shows what the arrows leave unsettled", () => {
    setup([card("c1", stall, 0), card("c2", paper, 100), card("c3", habit, 200)], [
      { id: "a1", from: "c1", to: "c2" },
      { id: "a2", from: "c1", to: "c3" },
    ]);
    expect(screen.getAllByRole("list", { name: "Not set by your arrows" })[0].textContent).toContain("points to 2 cards");
  });
});
