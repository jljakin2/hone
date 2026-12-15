import { describe, expect, it } from "vitest";

import type { BoardCard } from "./queries";
import { readPoints, type WriteItem } from "./write-points";

const items: WriteItem[] = [
  { kind: "idea", id: "i1", text: "Claim first", noteKind: null },
  { kind: "idea", id: "i2", text: "Then the draft", noteKind: null },
  { kind: "idea", id: "i3", text: "Waiting in the tray", noteKind: null },
  { kind: "note", id: "n1", text: "Paper beats screens", noteKind: "story" },
  { kind: "note", id: "n2", text: "No arrows yet", noteKind: null },
];

function card(id: string, of: { ideaId?: string; noteId?: string }, y: number): BoardCard {
  return { id, ideaId: of.ideaId ?? null, noteId: of.noteId ?? null, x: 0, y };
}

describe("readPoints", () => {
  it("lists the points in the order the arrows set, numbered as on the board", () => {
    const cards = [card("a", { ideaId: "i1" }, 0), card("b", { noteId: "n1" }, 100), card("c", { ideaId: "i2" }, 200)];
    const read = readPoints(items, cards, [
      { id: "x", from: "a", to: "c" },
      { id: "y", from: "a", to: "b" },
    ]);

    expect(read.points.map((point) => [point.number, point.item.text, point.depth])).toEqual([
      ["1", "Claim first", 0],
      ["1.1", "Paper beats screens", 1],
      ["1.2", "Then the draft", 1],
    ]);
    expect(read.problems).toEqual([{ kind: "branch", after: "a", cards: ["b", "c"] }]);
    expect(read.name("b")).toBe("Paper beats screens");
    expect(read.name("gone")).toBe("");
  });

  it("says why each other idea and note is not in the order, and never guesses a place for it", () => {
    const cards = [
      card("a", { ideaId: "i1" }, 0),
      card("b", { ideaId: "i2" }, 100),
      card("c", { noteId: "n1" }, 200),
      card("d", { noteId: "n2" }, 300),
    ];
    const read = readPoints(items, cards, [
      { id: "x", from: "a", to: "b" },
      { id: "y", from: "b", to: "a" },
      { id: "z", from: "b", to: "c" },
    ]);

    expect(read.points.map((point) => point.item.text)).toEqual(["Paper beats screens"]);
    expect(read.apart.map((one) => [one.item.text, one.why])).toEqual([
      ["No arrows yet", "no-arrows"],
      ["Claim first", "loop"],
      ["Then the draft", "loop"],
      ["Waiting in the tray", "tray"],
    ]);
  });

  it("has no points with no arrows, and keeps every idea and note apart", () => {
    const read = readPoints(items, [card("a", { ideaId: "i1" }, 0)], []);
    expect(read.points).toEqual([]);
    expect(read.apart.map((one) => one.why)).toEqual(["no-arrows", "tray", "tray", "tray", "tray"]);
  });

  it("ignores a card whose idea or note is no longer in the piece", () => {
    const read = readPoints(items, [card("a", { ideaId: "gone" }, 0), card("b", { ideaId: "i1" }, 10)], [
      { id: "x", from: "a", to: "b" },
    ]);
    expect(read.points).toEqual([]);
    expect(read.apart[0]).toEqual({ item: items[0], why: "no-arrows" });
  });
});
