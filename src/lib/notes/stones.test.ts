import { describe, expect, it } from "vitest";

import { type Box, farMax, labelLines, layoutStones, mapWidth, nearMax, placeStones, type StoneNote } from "./stones";

const note = (id: string): StoneNote => ({ id, title: `Note ${id}` });
const centre = note("c");

describe("layoutStones", () => {
  it("puts nothing around a note with no links", () => {
    expect(layoutStones(centre, [], [])).toMatchObject({ centre, near: [], far: [], moreNear: 0, moreFar: 0 });
  });

  it("keeps the linked notes in the order given", () => {
    const { near } = layoutStones(centre, [note("a"), note("b"), note("c2")], []);
    expect(near.map((stone) => stone.id)).toEqual(["a", "b", "c2"]);
  });

  it("shows each note one step further once, with every near note that reaches it, first the one it hangs under", () => {
    const { far } = layoutStones(
      centre,
      [note("a"), note("b")],
      [
        { from: "b", to: note("x") },
        { from: "a", to: note("x") },
        { from: "b", to: note("y") },
        // The centre and the near notes are never one step further.
        { from: "a", to: centre },
        { from: "a", to: note("b") },
        // A link from a note that is not near is no step at all.
        { from: "z", to: note("w") },
      ],
    );
    expect(far.map((stone) => [stone.id, stone.from])).toEqual([
      ["x", ["a", "b"]],
      ["y", ["b"]],
    ]);
  });

  it(`shows at most ${nearMax} near and ${farMax} far stones and counts the rest`, () => {
    const linked = Array.from({ length: 10 }, (_, i) => note(`n${i}`));
    const farLinks = Array.from({ length: 30 }, (_, i) => ({ from: `n${i % 10}`, to: note(`f${i}`) }));

    const stones = layoutStones(centre, linked, farLinks);
    expect(stones.near).toHaveLength(nearMax);
    expect(stones.far).toHaveLength(farMax);
    expect(stones.moreNear).toBe(10 - nearMax);
    expect(stones.moreFar).toBe(30 - farMax);
    // Every far stone hangs off a near stone on the map.
    const shown = new Set(stones.near.map((stone) => stone.id));
    for (const stone of stones.far) {
      expect(stone.from.length).toBeGreaterThan(0);
      expect(stone.from.every((id) => shown.has(id))).toBe(true);
    }
  });
});

// Titles of 45 to 60 characters, as writers give them.
const long = [
  "A draft stalls when the claim is still only a feeling", // 53
  "Margins are where the second thought lands on the page", // 54
  "Editing is thinking twice about the very same sentence", // 54
  "Notes that link themselves are notes that nobody reads", // 54
  "The second thought lands in the margin, never in the draft", // 58
  "Short notes are easier to link than long essays are", // 51
  "Every outline is a guess about where the argument goes", // 54
  "Reading notes aloud shows which ones still make sense", // 53
  "Most ideas arrive while walking, not while sitting down", // 55
  "A note that cannot be found again was never really kept", // 56
  "Rewriting the opening last saves the whole piece of work", // 56
  "The claim should fit on one line before the draft starts", // 56
  "Tags help only when they name a question, never a topic", // 55
  "Wide letters like WWW and MMM take far more room than ii", // 56
];
const titled = (id: string, title: string): StoneNote => ({ id, title });

function map(nearCount: number, farCount: number) {
  const title = (i: number) => long[i % long.length];
  const near = Array.from({ length: nearCount }, (_, i) => titled(`n${i}`, title(i)));
  const farLinks = Array.from({ length: farCount }, (_, i) => ({
    from: `n${i % nearCount}`,
    to: titled(`f${i}`, title(nearCount + i)),
  }));
  return placeStones(layoutStones(titled("c", "Think on paper, then on the screen, then on paper again"), near, farLinks));
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe("labelLines", () => {
  it("wraps a title at word breaks, as the browser will, and never says more than three lines", () => {
    expect(labelLines("A claim is a bet")).toBe(1);
    expect(labelLines("A draft stalls when the claim is still a feeling")).toBe(2);
    expect(labelLines(`${long[0]} ${long[1]}`)).toBe(3);
    expect(labelLines("x".repeat(400))).toBe(3);
    expect(labelLines("")).toBe(1);
  });
});

describe("placeStones", () => {
  it("puts this note in the middle and splits the near stones between its two sides", () => {
    const placed = map(5, 0);
    expect(placed.width).toBe(mapWidth);
    expect(placed.centre.x).toBe(mapWidth / 2);
    expect(placed.centre.y).toBe(placed.height / 2);
    const sides = placed.near.map((stone) => stone.side);
    expect(sides.filter((side) => side === "right")).toHaveLength(3);
    expect(sides.filter((side) => side === "left")).toHaveLength(2);
    for (const stone of placed.near) {
      if (stone.side === "right") expect(stone.box.x).toBeGreaterThan(placed.centre.x);
      else expect(stone.box.x + stone.box.width).toBeLessThan(placed.centre.x);
    }
  });

  it("hangs every far stone beyond its near stone, on the same side, further from the middle", () => {
    const placed = map(5, 8);
    for (const stone of placed.far) {
      const parent = placed.near.find((near) => near.id === stone.from[0])!;
      expect(stone.side).toBe(parent.side);
      expect(stone.box.y).toBeGreaterThan(parent.box.y);
      if (stone.side === "right") expect(stone.box.x).toBeGreaterThan(parent.box.x);
      else expect(stone.box.x + stone.box.width).toBeLessThan(parent.box.x + parent.box.width);
    }
  });

  it.each([
    [3, 0],
    [5, 0],
    [5, 8],
    [nearMax, farMax],
  ])("lets no two stones touch, all inside the map, with %i near and %i far stones of long titles", (near, far) => {
    const placed = map(near, far);
    const centreBox = placed.centre.box;
    const boxes = [centreBox, ...placed.near.map((stone) => stone.box), ...placed.far.map((stone) => stone.box)];
    expect(boxes).toHaveLength(1 + Math.min(near, nearMax) + Math.min(far, farMax));
    for (const [i, a] of boxes.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width).toBeLessThanOrEqual(placed.width);
      expect(a.y + a.height).toBeLessThanOrEqual(placed.height);
      for (const b of boxes.slice(i + 1)) expect(overlap(a, b)).toBe(false);
    }
  });

  it("makes room for a stone the browser drew taller than guessed", () => {
    const guessed = map(3, 0);
    const first = guessed.near[0];
    const measured = placeStones(
      layoutStones(guessed.centre, guessed.near, []),
      { [first.id]: first.box.height + 40 },
    );
    expect(measured.near[0].box.height).toBe(first.box.height + 40);
    expect(measured.height).toBeGreaterThan(guessed.height);
  });

  it("grows taller as stones are added, and draws a line to each", () => {
    expect(map(5, 8).height).toBeGreaterThan(map(3, 0).height);
    const placed = map(5, 8);
    expect(placed.lines.filter((line) => line.ring === "near")).toHaveLength(5);
    expect(placed.lines.filter((line) => line.ring === "far")).toHaveLength(8);
  });
});
