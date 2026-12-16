import { describe, expect, it } from "vitest";

import { farMax, layoutStones, nearMax, type StoneNote } from "./stones";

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
