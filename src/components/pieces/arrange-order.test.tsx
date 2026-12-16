import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readOrder, type BoardArrow } from "@/lib/pieces/board-order";
import { pick } from "@/test/pick";

import { ArrangeOrder, problemText } from "./arrange-order";

afterEach(cleanup);

const names = new Map([
  ["a", "Open with the stall"],
  ["b", "Name the claim"],
  ["c", "Show the draft"],
  ["d", "A loose thought"],
]);
const spots = [
  { id: "a", x: 0, y: 0 },
  { id: "b", x: 0, y: 100 },
  { id: "c", x: 0, y: 200 },
  { id: "d", x: 0, y: 300 },
];

function renderOrder(arrows: BoardArrow[], removing = new Set<string>()) {
  const props = {
    onDraw: vi.fn<(from: string, to: string) => void>(),
    onRemove: vi.fn<(arrow: BoardArrow) => void>(),
    onShow: vi.fn<(cardIds: string[]) => void>(),
  };
  render(<ArrangeOrder order={readOrder(spots, arrows)} arrows={arrows} names={names} removing={removing} {...props} />);
  return { ...props, order: within(screen.getByRole("region", { name: "Order" })) };
}

describe("ArrangeOrder", () => {
  it("asks for an arrow while there is none", () => {
    const { order } = renderOrder([]);
    expect(order.getByText("Draw an arrow from one card to another to set the order.")).toBeTruthy();
    expect(order.queryByRole("list", { name: "Order from your arrows" })).toBeNull();
    expect(order.getByRole("list", { name: "On the board, no arrows yet" }).textContent).toBe(
      "Open with the stallName the claimShow the draftA loose thought",
    );
  });

  it("numbers the cards the arrows put in order, and lists and removes the arrows", () => {
    const arrows = [
      { id: "1", from: "a", to: "b" },
      { id: "2", from: "b", to: "c" },
    ];
    const { order, onRemove } = renderOrder(arrows);

    expect(
      order.getAllByRole("listitem").slice(0, 3).map((item) => item.textContent),
    ).toEqual(["1Open with the stall", "2Name the claim", "3Show the draft"]);
    expect(order.getByRole("list", { name: "On the board, no arrows yet" }).textContent).toBe("A loose thought");
    expect(order.queryByRole("list", { name: "Not set by your arrows" })).toBeNull();

    fireEvent.click(order.getByRole("button", { name: "Remove arrow from Name the claim to Show the draft" }));
    expect(onRemove).toHaveBeenCalledWith(arrows[1]);
  });

  it("says what the arrows leave open, marks a card reached twice, and shows the cards a line names", () => {
    const { order, onShow } = renderOrder([
      { id: "1", from: "a", to: "b" },
      { id: "2", from: "a", to: "c" },
      { id: "3", from: "b", to: "d" },
      { id: "4", from: "c", to: "d" },
    ]);

    expect(order.getByText("Also after “Name the claim”")).toBeTruthy();
    const open = order.getByRole("list", { name: "Not set by your arrows" });
    expect(open.textContent).toContain(
      "“Open with the stall” points to 2 cards: “Name the claim”, “Show the draft”. No arrow sets their order, so they are listed by where they sit, top to bottom.",
    );
    fireEvent.click(within(open).getByRole("button", { name: "Show" }));
    expect(onShow).toHaveBeenCalledWith(["a", "b", "c"]);
  });

  it("indents each card under the card its arrow comes from", () => {
    const { order } = renderOrder([
      { id: "1", from: "a", to: "b" },
      { id: "2", from: "b", to: "c" },
      { id: "3", from: "b", to: "d" },
    ]);
    const items = within(order.getByRole("list", { name: "Order from your arrows" })).getAllByRole("listitem");
    expect(items.map((item) => [item.textContent, item.style.paddingInlineStart])).toEqual([
      ["1Open with the stall", "0rem"],
      ["2Name the claim", "0rem"],
      ["2.1Show the draft", "1.25rem"],
      ["2.2A loose thought", "1.25rem"],
    ]);
  });

  it("shows each arrow's full text, and keeps a row being removed in its place", () => {
    const arrows = [
      { id: "1", from: "a", to: "b" },
      { id: "2", from: "b", to: "c" },
    ];
    const { order } = renderOrder(arrows, new Set(["1"]));
    const list = within(order.getByRole("list", { name: (accessibleName) => accessibleName === "Arrows" }));
    expect(list.getByText("Open with the stall → Name the claim").getAttribute("title")).toBe(
      "Open with the stall → Name the claim",
    );
    // The row being removed stays in its place, struck through, and nothing is disabled while it goes.
    expect(list.getByText("Open with the stall → Name the claim").hasAttribute("data-removing")).toBe(true);
    expect(list.getByText("Name the claim → Show the draft").hasAttribute("data-removing")).toBe(false);
    expect(list.getAllByRole("button").some((button) => button.hasAttribute("disabled"))).toBe(false);
  });

  it("tells apart cards with the same text", async () => {
    render(
      <ArrangeOrder
        order={readOrder(spots.slice(0, 3), [])}
        arrows={[]}
        names={new Map([["a", "Same words"], ["b", "Same words"], ["c", "Other words"]])}
        removing={new Set()}
        onDraw={vi.fn()}
        onRemove={vi.fn()}
        onShow={vi.fn()}
      />,
    );
    expect(screen.getByRole("list", { name: "On the board, no arrows yet" }).textContent).toBe(
      "Same words (1)Same words (2)Other words",
    );
    await pick("Arrow from", "Same words (2)");
    expect(screen.getByRole("combobox", { name: "Arrow from" }).textContent).toContain("Same words (2)");
  });

  it("draws an arrow between two picked cards, once", async () => {
    const { order, onDraw } = renderOrder([{ id: "1", from: "a", to: "b" }]);
    const draw = order.getByRole("button", { name: "Draw arrow" });
    expect(draw.hasAttribute("disabled")).toBe(true);

    await pick("Arrow from", "Open with the stall");
    await pick("Arrow to", "Name the claim");
    // That arrow is already there.
    expect(draw.hasAttribute("disabled")).toBe(true);

    await pick("Arrow to", "Show the draft");
    fireEvent.click(draw);
    expect(onDraw).toHaveBeenCalledWith("a", "c");
  });

  it("offers no arrow to draw with fewer than two cards", () => {
    render(
      <ArrangeOrder
        order={readOrder([spots[0]], [])}
        arrows={[]}
        names={new Map([["a", "Alone"]])}
        removing={new Set()}
        onDraw={vi.fn()}
        onRemove={vi.fn()}
        onShow={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Draw arrow" })).toBeNull();
  });
});

describe("problemText", () => {
  const name = (id: string) => names.get(id) ?? id;

  it("puts each problem in plain words", () => {
    expect(problemText({ kind: "flows", starts: ["a", "c"] }, name)).toBe(
      "Your arrows make 2 separate flows. Nothing sets which comes first, so they are listed by where they start, top to bottom.",
    );
    expect(problemText({ kind: "loop", cycle: ["a", "b", "a"], cards: ["a", "b"] }, name)).toBe(
      "These arrows go round in a circle: Open with the stall → Name the claim → Open with the stall. Remove an arrow to set where it starts.",
    );
  });

  it("says where separate flows meet", () => {
    expect(problemText({ kind: "join", at: "d", from: ["a", "c"] }, name)).toBe(
      "Separate lines of arrows meet at “A loose thought”: from “Open with the stall” and “Show the draft”. No arrow sets which comes first, so they are listed by where they start, top to bottom, with “A loose thought” after them.",
    );
  });

  it("counts the cards caught in a loop beyond the one way round it", () => {
    expect(problemText({ kind: "loop", cycle: ["a", "b", "a"], cards: ["a", "b", "c"] }, name)).toContain(
      "1 more card is caught in it.",
    );
    expect(problemText({ kind: "loop", cycle: ["a", "b", "a"], cards: ["a", "b", "c", "d"] }, name)).toContain(
      "2 more cards are caught in it.",
    );
  });
});
