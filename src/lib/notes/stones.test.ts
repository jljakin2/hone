import { describe, expect, it } from "vitest";

import { farMax, layoutStones, nearMax, type StoneNote } from "./stones";

const note = (id: string): StoneNote => ({ id, title: `Note ${id}` });
const centre = note("c");

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe("layoutStones", () => {
  it("puts nothing around a note with no links", () => {
    expect(layoutStones(centre, [], [])).toMatchObject({ centre, near: [], far: [], moreNear: 0, moreFar: 0 });
  });

  it("places linked notes on a ring around the centre, the first at the top", () => {
    const { near, labelWidth } = layoutStones(centre, [note("a"), note("b"), note("c2")], []);
    expect(near.map((stone) => stone.id)).toEqual(["a", "b", "c2"]);
    expect(near[0]).toMatchObject({ x: 50, y: 29 });
    for (const stone of near) expect(distance(stone, { x: 50, y: 50 })).toBeCloseTo(21, 1);
    expect(labelWidth).toBe(34);
  });

  it("gives one or two linked notes wide labels on a small ring", () => {
    const { near, labelWidth } = layoutStones(centre, [note("a"), note("b")], []);
    expect(near.map(({ x, y }) => ({ x, y }))).toEqual([
      { x: 50, y: 34 },
      { x: 50, y: 66 },
    ]);
    expect(labelWidth).toBe(64);
  });

  it("sets four linked notes on the diagonals, away from the sides", () => {
    const { near } = layoutStones(centre, [note("a"), note("b"), note("c2"), note("d")], []);
    for (const stone of near) {
      expect(Math.abs(stone.x - 50)).toBeCloseTo(Math.abs(stone.y - 50), 1);
    }
  });

  it("sets five linked notes on the six places six would take", () => {
    const five = layoutStones(centre, ["a", "b", "c2", "d", "e"].map(note), []).near;
    const six = layoutStones(centre, ["a", "b", "c2", "d", "e", "f"].map(note), []).near;
    expect(five.map(({ x, y }) => ({ x, y }))).toEqual(six.slice(0, 5).map(({ x, y }) => ({ x, y })));
  });

  it("places notes one step further on an outer ring, once each, with every near note that reaches them", () => {
    const { far } = layoutStones(
      centre,
      [note("a"), note("b")],
      [
        { from: "a", to: note("x") },
        { from: "b", to: note("x") },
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
    for (const stone of far) expect(distance(stone, { x: 50, y: 50 })).toBeCloseTo(45, 1);
  });

  it(`shows at most ${nearMax} near and ${farMax} far stones and counts the rest`, () => {
    const linked = Array.from({ length: 10 }, (_, i) => note(`n${i}`));
    const farLinks = Array.from({ length: 30 }, (_, i) => ({ from: `n${i % 10}`, to: note(`f${i}`) }));

    const stones = layoutStones(centre, linked, farLinks);
    expect(stones.near).toHaveLength(nearMax);
    expect(stones.far).toHaveLength(farMax);
    expect(stones.moreNear).toBe(10 - nearMax);
    expect(stones.moreFar).toBe(30 - farMax);
    // Every far stone hangs off a near stone on the page.
    const shown = new Set(stones.near.map((stone) => stone.id));
    for (const stone of stones.far) {
      expect(stone.from.length).toBeGreaterThan(0);
      expect(stone.from.every((id) => shown.has(id))).toBe(true);
    }
  });

  it("spaces the far ring evenly however the notes cluster", () => {
    const linked = Array.from({ length: 6 }, (_, i) => note(`n${i}`));
    const farLinks = Array.from({ length: 12 }, (_, i) => ({ from: "n3", to: note(`f${i}`) }));

    const { far } = layoutStones(centre, linked, farLinks);
    const gaps = far.map((stone, i) => distance(stone, far[(i + 1) % far.length]));
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0], 1);
    expect(gaps[0]).toBeGreaterThan(20);
  });

  it("turns the far ring so a lone group sits beside its near stone", () => {
    const { near, far } = layoutStones(centre, [note("a"), note("b")], [{ from: "b", to: note("x") }]);
    // b sits at the bottom of the near ring; x sits below it.
    expect(far[0].x).toBeCloseTo(near[1].x, 1);
    expect(far[0].y).toBeGreaterThan(near[1].y);
  });
});
