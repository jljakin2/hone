// Titles sit under their nodes in small grey type, as in Obsidian, with what
// Obsidian lacks: they come out by weight as the zoom grows, the most linked
// first, and none lies over another. One with no room under its node goes
// over it or beside it, and close in, where every node is named, a little
// further off if it must.

import type { PlacedItem } from "./graph";

/** Never smaller: a title is for reading. Close in it is set larger, by `scale`. */
export const titleSize = 11;
export const titleLeading = 13;
/** The widest a title's line runs before it breaks; it has two lines at most. */
const widest = 132;
const gap = 4;

export type Words = { lines: string[]; width: number };

/** A title on one or two lines, the second cut short with an ellipsis if it must be. */
export function breakTitle(title: string, measure: (text: string) => number): Words {
  const lines: string[] = [];
  let line = "";
  const words = title.split(/\s+/).filter(Boolean);
  for (let at = 0; at < words.length; at += 1) {
    const longer = line ? `${line} ${words[at]}` : words[at];
    if (!line || measure(longer) <= widest) {
      line = longer;
      continue;
    }
    if (lines.length === 1) {
      line = `${line}…`;
      break;
    }
    lines.push(line);
    line = words[at];
  }
  // One word longer than the line, or a last line the ellipsis has made too long.
  while (line.length > 2 && measure(line) > widest) line = `${line.slice(0, line.endsWith("…") ? -2 : -1).trimEnd()}…`;
  lines.push(line);
  return { lines, width: Math.max(...lines.map(measure)) };
}

/**
 * How far in the graph must be for an item's title to be offered, in doublings
 * of the zoom that shows the whole graph: none from all the way out, the most
 * linked a step in, and the rest a few at a time over the three steps after,
 * so the middle of the zoom is not a wall of titles.
 */
export const titleFrom = (rank: number, count: number) => 0.7 + 2.4 * Math.sqrt(rank / Math.max(1, count));

export type Box = [left: number, top: number, right: number, bottom: number];

/** A node on the screen: its middle, and how far it reaches. */
export type Spot = { item: PlacedItem; x: number; y: number; reach: number };

export type Wanted = Spot & {
  words: Words;
  /** Named whatever is under it: what is pointed at or picked. */
  forced?: boolean;
  /** Where its title was last, to be tried first, so a title does not hop about. */
  side?: number;
};

/** A title that has a place: where the middle of its top edge is from the middle of its node, and which place that is. */
export type Fitted = Wanted & { dx: number; dy: number; side: number };

/** The places a title is tried in, the nearest first: under its node, over it, either side, then each of those a little off. */
function sidesOf(reach: number, half: number, tall: number, leading: number): [number, number][] {
  const [under, over, beside] = [reach + gap, -reach - gap - tall, reach + gap + half];
  return [
    [0, under],
    [0, over],
    [beside, -tall / 2],
    [-beside, -tall / 2],
    [half * 0.7, under],
    [-half * 0.7, under],
    [half * 0.7, over],
    [-half * 0.7, over],
    [beside, tall / 2],
    [-beside, tall / 2],
    [beside, -tall * 1.5],
    [-beside, -tall * 1.5],
    [0, under + leading],
    [0, over - leading],
    [beside, under],
    [-beside, under],
    [beside, over],
    [-beside, over],
    [half * 1.4, under + leading],
    [-half * 1.4, under + leading],
    [half * 1.4, over - leading],
    [-half * 1.4, over - leading],
    [0, under + leading * 2],
    [0, over - leading * 2],
    // In a crowd, further off still, ring by ring, before any title is set over another.
    ...[2, 3, 4].flatMap((ring) =>
      Array.from({ length: 12 }, (_, at): [number, number] => {
        const turn = (at / 12) * Math.PI * 2;
        return [Math.sin(turn) * (beside + half * 0.5 * (ring - 1)), -tall / 2 - Math.cos(turn) * (reach + gap + tall * 0.5 + tall * 0.9 * (ring - 1))];
      }),
    ),
  ];
}

const cell = 96;
/** A title or a panel: nothing is set over one. A node is in the way only of the titles of nodes with less weight than it. */
const always = -1;

type Held = { box: Box; rank: number };

/** Boxes kept by where they are, so one is tried against its neighbours only. */
class Taken {
  private cells = new Map<number, Held[]>();

  private each(box: Box, visit: (key: number) => boolean | void): boolean {
    for (let column = Math.floor(box[0] / cell); column <= Math.floor(box[2] / cell); column += 1) {
      for (let row = Math.floor(box[1] / cell); row <= Math.floor(box[3] / cell); row += 1) {
        if (visit(column * 4096 + row)) return true;
      }
    }
    return false;
  }

  add(box: Box, rank: number) {
    const held = { box, rank };
    this.each(box, (key) => {
      const boxes = this.cells.get(key);
      if (boxes) boxes.push(held);
      else this.cells.set(key, [held]);
    });
  }

  /** Whether a box lies over one taken by something of more weight than `rank`. */
  hits(box: Box, rank: number): boolean {
    return this.each(box, (key) => this.cells.get(key)?.some(({ box: other, rank: its }) => its < rank && box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]));
  }
}

/**
 * Of the titles wanted, those that fit, the first asked for first. A title
 * never lies over another title, a panel, or a node with more links than its
 * own, and is never cut by the edge of the screen: it is tried under its node,
 * then over it, then beside it, then a little off each. A small dot may sit
 * behind the words of a weightier neighbour, as on a map a village does behind
 * a city's name. With `every`, as at the closest zoom, none is left out: one
 * with no free place at all goes where it lies over no other title. `scale`
 * is how much larger than `titleSize` the titles are set.
 */
export function fitTitles(wanted: Wanted[], nodes: Spot[], covers: Box[], width: number, height: number, every: boolean, scale = 1): Fitted[] {
  const [taken, words] = [new Taken(), new Taken()];
  for (const cover of covers) taken.add(cover, always);
  for (const node of nodes) taken.add([node.x - node.reach, node.y - node.reach, node.x + node.reach, node.y + node.reach], node.item.rank);
  const fitted: Fitted[] = [];
  for (const title of wanted) {
    const half = (title.words.width * scale) / 2 + 3;
    const tall = title.words.lines.length * titleLeading * scale;
    const sides = sidesOf(title.reach, half, tall, titleLeading * scale);
    const boxAt = (side: number): Box => [title.x + sides[side][0] - half, title.y + sides[side][1] - 1, title.x + sides[side][0] + half, title.y + sides[side][1] + tall];
    const order = sides.map((_, side) => side);
    // Where it was last is tried first, unless it can go back under its node.
    if (title.side) order.splice(1, 0, ...order.splice(order.indexOf(title.side), 1));
    const free = (rank: number) =>
      order.find((one) => {
        const box = boxAt(one);
        return box[0] >= 2 && box[2] <= width - 2 && box[1] >= 2 && box[3] <= height - 2 && !taken.hits(box, rank);
      });
    // Where every node is named, a title first looks for a place over no node at all.
    let side = (every && !title.forced ? free(Infinity) : undefined) ?? free(title.forced ? always + 0.5 : title.item.rank);
    const inView = title.x >= 0 && title.x <= width && title.y >= 0 && title.y <= height;
    if (side === undefined && !((every && inView) || title.forced)) continue;
    // No place is free: one that lies over no other title, though a panel may hide it or the edge cut it; under the node if there is not even that.
    side ??= order.find((one) => !words.hits(boxAt(one), always + 0.5)) ?? 0;
    taken.add(boxAt(side), always);
    words.add(boxAt(side), always);
    fitted.push({ ...title, dx: sides[side][0], dy: sides[side][1], side });
  }
  return fitted;
}
