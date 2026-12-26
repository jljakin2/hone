// Titles sit under their nodes in small type, as in Obsidian: directly under,
// centred, or where there is no room under, directly over or beside. What Obsidian lacks
// is that none lies over another or over a node: they come out by weight as
// the zoom grows, the most linked first, each fading in as the graph nears it,
// and one with no room at its node stays a dot until there is room. A title is never cut to a
// stub: it is shown whole or not at all.

import type { PlacedItem } from "./graph";

/** Never smaller: a title is for reading. It grows with the zoom, by `scale`. */
export const titleSize = 12;
export const titleLeading = 15;
/** The widest a title's line runs before it breaks. */
const widest = 156;
/** A title has this many lines at most; only one longer than that ends early, at a word. */
const most = 3;
const gap = 4;

export type Words = { lines: string[]; width: number };

/** A title on up to three lines, broken between words. One too long for three ends at a whole word, with an ellipsis. */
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
    if (lines.length === most - 1) {
      line = `${line}…`;
      break;
    }
    lines.push(line);
    line = words[at];
  }
  lines.push(line);
  return { lines, width: Math.max(...lines.map(measure)) };
}

/**
 * How far in the graph must be for an item's title to be offered, in doublings
 * of the zoom that shows the whole graph. With all of it on the screen only
 * the few most linked are named; every one is offered two doublings in, and
 * from there what is shown is what has room.
 */
export const titleFrom = (rank: number, count: number) => -0.35 + 2.45 * Math.sqrt(rank / Math.max(1, count));

/** Over how many doublings of the zoom a title comes from nothing to full. */
export const titleFade = 0.35;

export type Box = [left: number, top: number, right: number, bottom: number];

/** A node on the screen: its middle, and how far it reaches. */
export type Spot = { item: PlacedItem; x: number; y: number; reach: number };

/** Where a title may lie, in the order tried: under its node, over it, to its right, to its left. */
const sides = ["under", "over", "right", "left"] as const;
export type Side = (typeof sides)[number];

export type Wanted = Spot & {
  words: Words;
  /** Named whatever is under it: what is pointed at or picked. */
  forced?: boolean;
  /** Where its title lay when last fitted, which is tried first, so a title does not hop about its node as the graph moves. */
  was?: Side;
};

/** A title that has its place: where the middle of its top edge is from the middle of its node. */
export type Fitted = Wanted & { dx: number; dy: number; side: Side };

const cell = 96;

/** Boxes kept by where they are, so one is tried against its neighbours only. */
class Taken {
  private cells = new Map<number, Box[]>();

  private each(box: Box, visit: (key: number) => boolean | void): boolean {
    for (let column = Math.floor(box[0] / cell); column <= Math.floor(box[2] / cell); column += 1) {
      for (let row = Math.floor(box[1] / cell); row <= Math.floor(box[3] / cell); row += 1) {
        if (visit(column * 4096 + row)) return true;
      }
    }
    return false;
  }

  add(box: Box) {
    this.each(box, (key) => {
      const boxes = this.cells.get(key);
      if (boxes) boxes.push(box);
      else this.cells.set(key, [box]);
    });
  }

  hits(box: Box): boolean {
    return this.each(box, (key) => this.cells.get(key)?.some((other) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]));
  }
}

const inside = (x: number, y: number, box: Box) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];

/** Where a title of these words lies at a node, with a little air round it. */
export function titleBox({ x, y, reach }: Pick<Spot, "x" | "y" | "reach">, words: Words, scale: number, side: Side = "under"): Box {
  const half = (words.width * scale) / 2 + 5;
  const tall = words.lines.length * titleLeading * scale;
  const beside = side === "right" ? reach + gap + half : side === "left" ? -(reach + gap + half) : 0;
  const top = side === "under" ? y + reach + gap : side === "over" ? y - reach - gap - tall : y - tall / 2;
  return [x + beside - half, top - 1, x + beside + half, top + tall];
}

/**
 * Of the titles wanted, those that fit, the first asked for first. A title is
 * directly under its own node, or failing that directly over or beside it. It
 * is shown if, there, it touches no title already shown and no other node;
 * otherwise it is left out, and comes when the graph is closer. One whose node is off the screen or under a panel
 * is not shown. What is pointed at or picked is named whatever lies under its
 * title. `scale` is how much larger than `titleSize` the titles are set.
 */
export function fitTitles(wanted: Wanted[], nodes: Spot[], covers: Box[], width: number, height: number, scale: number): Fitted[] {
  const taken = new Taken();
  for (const node of nodes) taken.add([node.x - node.reach, node.y - node.reach, node.x + node.reach, node.y + node.reach]);
  const fitted: Fitted[] = [];
  // What must be named is placed first, so nothing else is set over it.
  for (const title of [...wanted.filter((one) => one.forced), ...wanted.filter((one) => !one.forced)]) {
    if (title.x < 0 || title.x > width || title.y < 0 || title.y > height || covers.some((cover) => inside(title.x, title.y, cover))) continue;
    const tried = title.forced ? sides.slice(0, 1) : title.was ? [title.was, ...sides.filter((side) => side !== title.was)] : sides;
    const free = (box: Box) => !taken.hits(box) && !covers.some((cover) => box[0] < cover[2] && cover[0] < box[2] && box[1] < cover[3] && cover[1] < box[3]);
    const side = tried.find((one) => title.forced || free(titleBox(title, title.words, scale, one)));
    if (!side) continue;
    const box = titleBox(title, title.words, scale, side);
    taken.add(box);
    fitted.push({ ...title, side, dx: (box[0] + box[2]) / 2 - title.x, dy: box[1] + 1 - title.y });
  }
  return fitted;
}
