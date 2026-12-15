import { describe, expect, it } from "vitest";

import { readOrder, type BoardArrow, type PlacedCard } from "./board-order";

// Cards are named by letter. Each sits at its own spot; y is top to bottom.
function cards(spots: Record<string, [number, number]>): PlacedCard[] {
  return Object.entries(spots).map(([id, [x, y]]) => ({ id, x, y }));
}

function arrows(...pairs: string[]): BoardArrow[] {
  return pairs.map((pair) => {
    const [from, to] = pair.split(">");
    return { id: pair, from, to };
  });
}

function numbered(order: ReturnType<typeof readOrder>) {
  return order.items.map((item) => `${item.number} ${item.cardId}`);
}

describe("readOrder", () => {
  it("reads one chain of arrows as a numbered list, whatever the cards' places", () => {
    const order = readOrder(cards({ a: [0, 300], b: [0, 0], c: [400, 100] }), arrows("a>b", "b>c"));

    expect(numbered(order)).toEqual(["1 a", "2 b", "3 c"]);
    expect(order.items.map((item) => item.depth)).toEqual([0, 0, 0]);
    expect(order.problems).toEqual([]);
    expect(order.unconnected).toEqual([]);
  });

  it("numbers each card under the card its arrow comes from, so a strand stays together", () => {
    // b branches to d (higher on the board) and c; d goes on to e.
    const order = readOrder(
      cards({ a: [0, 0], b: [0, 100], c: [0, 400], d: [200, 200], e: [200, 300] }),
      arrows("a>b", "b>c", "b>d", "d>e"),
    );

    expect(order.items).toEqual([
      { cardId: "a", number: "1", depth: 0, alsoFollows: [] },
      { cardId: "b", number: "2", depth: 0, alsoFollows: [] },
      { cardId: "d", number: "2.1", depth: 1, alsoFollows: [] },
      { cardId: "e", number: "2.1.1", depth: 2, alsoFollows: [] },
      { cardId: "c", number: "2.2", depth: 1, alsoFollows: [] },
    ]);
    expect(order.problems).toEqual([{ kind: "branch", after: "b", cards: ["d", "c"] }]);
  });

  it("lists a card two arrows point to once, after both, and says what else it follows", () => {
    const order = readOrder(
      cards({ a: [0, 0], b: [0, 100], c: [100, 200], d: [0, 300] }),
      arrows("a>b", "a>c", "b>d", "c>d"),
    );

    expect(numbered(order)).toEqual(["1 a", "1.1 b", "1.2 c", "1.2.1 d"]);
    expect(order.items.find((item) => item.cardId === "d")?.alsoFollows).toEqual(["b"]);
    expect(order.problems).toEqual([{ kind: "branch", after: "a", cards: ["b", "c"] }]);
  });

  it("lists a card where two separate flows meet after both, and says they meet", () => {
    const order = readOrder(
      cards({ blank: [0, 0], hem: [0, 200], editors: [300, 100] }),
      arrows("blank>hem", "editors>hem"),
    );

    expect(numbered(order)).toEqual(["1 blank", "2 editors", "3 hem"]);
    expect(order.items[2].alsoFollows).toEqual(["blank"]);
    expect(order.problems).toEqual([{ kind: "join", at: "hem", from: ["blank", "editors"] }]);
  });

  it("never lists a card before a card with an arrow into it", () => {
    // Many boards with arrows that only go forward, so none loops.
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let board = 0; board < 200; board++) {
      const ids = Array.from({ length: 8 }, (_, i) => `k${i}`);
      const spots = ids.map((id) => ({ id, x: Math.floor(random() * 500), y: Math.floor(random() * 500) }));
      const drawn: BoardArrow[] = [];
      for (let from = 0; from < ids.length; from++) {
        for (let to = from + 1; to < ids.length; to++) {
          if (random() < 0.25) drawn.push({ id: `${from}>${to}`, from: ids[from], to: ids[to] });
        }
      }
      const order = readOrder(spots, drawn);
      const at = new Map(order.items.map((item, index) => [item.cardId, index]));
      for (const arrow of drawn) expect(at.get(arrow.from)).toBeLessThan(at.get(arrow.to) as number);
      for (const item of order.items) {
        const parent = item.number.split(".").slice(0, -1).join(".");
        if (parent) expect(order.items.some((other) => other.number === parent)).toBe(true);
      }
    }
  });

  it("does not number a loop, and names it as a problem", () => {
    const order = readOrder(
      cards({ a: [0, 0], b: [0, 100], c: [0, 200], d: [0, 300] }),
      arrows("a>b", "b>c", "c>b", "c>d"),
    );

    // a still starts; b and c loop; d follows the loop, so it starts a flow of its own.
    expect(numbered(order)).toEqual(["1 a", "2 d"]);
    expect(order.problems).toContainEqual({ kind: "loop", cycle: ["b", "c", "b"], cards: ["b", "c"] });
    expect(order.problems).toContainEqual({ kind: "flows", starts: ["a", "d"] });
  });

  it("finds a loop with no way in", () => {
    const order = readOrder(cards({ a: [0, 0], b: [0, 100], c: [0, 200] }), arrows("a>b", "b>c", "c>a"));

    expect(order.items).toEqual([]);
    expect(order.problems).toEqual([{ kind: "loop", cycle: ["a", "b", "c", "a"], cards: ["a", "b", "c"] }]);
  });

  it("keeps separate flows apart, by where they start, and says so", () => {
    const order = readOrder(
      cards({ a: [0, 300], b: [0, 400], c: [300, 0], d: [300, 100] }),
      arrows("a>b", "c>d"),
    );

    expect(numbered(order)).toEqual(["1 c", "2 d", "3 a", "4 b"]);
    expect(order.problems).toEqual([{ kind: "flows", starts: ["c", "a"] }]);
  });

  it("leaves cards with no arrows out of the order, top to bottom then left to right", () => {
    const order = readOrder(cards({ a: [0, 0], b: [0, 100], c: [300, 500], d: [100, 500] }), arrows("a>b"));

    expect(numbered(order)).toEqual(["1 a", "2 b"]);
    expect(order.unconnected).toEqual(["d", "c"]);
    expect(order.problems).toEqual([]);
  });

  it("has nothing to read from an empty board or one with no arrows", () => {
    expect(readOrder([], [])).toEqual({ items: [], problems: [], unconnected: [] });
    expect(readOrder(cards({ a: [0, 0] }), [])).toEqual({ items: [], problems: [], unconnected: ["a"] });
  });

  it("ignores an arrow to a card that is not on the board", () => {
    const order = readOrder(cards({ a: [0, 0], b: [0, 100] }), arrows("a>b", "b>gone"));
    expect(numbered(order)).toEqual(["1 a", "2 b"]);
  });
});
