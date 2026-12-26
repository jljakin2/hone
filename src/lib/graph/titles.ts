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
 * of the zoom the graph opens at. As it opens the `first` most linked are
 * named; every one is offered two doublings in, and from there what is shown
 * is what has room. A title is shown or it is not: there is no half-shown one.
 */
export const titleFrom = (rank: number, count: number, first: number) => 2.2 * (Math.sqrt(rank / Math.max(1, count)) - Math.sqrt(Math.min(first, count) / Math.max(1, count)));

export type Box = [left: number, top: number, right: number, bottom: number];

/** A node on the screen: its middle, and how far it reaches. */
export type Spot = { item: PlacedItem; x: number; y: number; reach: number };

/** Where a title may lie, in the order tried: under its node, over it, to its right, to its left. */
const sides = ["under", "over", "right", "left"] as const;
export type Side = (typeof sides)[number];

export type Wanted = Spot & {
  words: Words;
  /** Named even with no free place for it: what is pointed at or picked. */
  forced?: boolean;
  /** Looked for a little further from its node too: what is lit, and the few named as the graph opens. */
  keen?: boolean;
  /**
   * One of the few named as the graph opens, where the dots stand too close
   * for any title to lie between them: with no free place it takes the place
   * by its node that hides the fewest dots, and is raised over them.
   */
  leads?: boolean;
  /** Where its title lay when last fitted, which is tried first, so a title does not hop about its node as the graph moves. */
  was?: Side;
};

/** A title that has its place: where the middle of its top edge is from the middle of its node. */
export type Fitted = Wanted & { dx: number; dy: number; side: Side; raised: boolean };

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

  /** How many of the boxes kept this one touches. */
  count(box: Box): number {
    const found = new Set<Box>();
    this.each(box, (key) => {
      for (const other of this.cells.get(key) ?? []) if (box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]) found.add(other);
    });
    return found.size;
  }

  hits(box: Box): boolean {
    return this.each(box, (key) => this.cells.get(key)?.some((other) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3]));
  }
}

const inside = (x: number, y: number, box: Box) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];

/** The air kept round a title: no other title, node or line comes nearer its letters. */
export const titleAir = { x: 5, y: 3 };
/** Nothing is set nearer the edge of the graph than this. */
const margin = 3;

/** Where a title of these words lies at a node, air included: on one of its four sides, `ring` lines of type further off. */
export function titleBox({ x, y, reach }: Pick<Spot, "x" | "y" | "reach">, words: Words, scale: number, side: Side = "under", ring = 0): Box {
  const half = (words.width * scale) / 2 + titleAir.x;
  const tall = words.lines.length * titleLeading * scale + 2 * titleAir.y;
  const off = reach + gap - titleAir.y + ring * titleLeading * scale;
  const beside = side === "right" ? off + titleAir.y + half : side === "left" ? -(off + titleAir.y + half) : 0;
  const top = side === "under" ? y + off : side === "over" ? y - off - tall : y - tall / 2;
  return [x + beside - half, top, x + beside + half, top + tall];
}

/**
 * Of the titles wanted, those that fit, the first asked for first. A title is
 * directly under its own node, or failing that directly over or beside it;
 * a keen one may stand a few lines further off. It is shown if, there, it
 * touches no title already shown, no node and no panel, and is whole inside
 * the graph's edges: one that would cross the left or right edge is slid in
 * along it. Otherwise it is left out, and comes when the graph is closer.
 * One whose node is off the screen or under a panel is not shown. What is
 * pointed at or picked is named even with no free place, and so are the few
 * that lead as the graph opens: there it stands over the fewest dots it can,
 * raised above them, and over no other title. `scale` is how much larger than `titleSize` the titles are set.
 */
export function fitTitles(wanted: Wanted[], nodes: Spot[], covers: Box[], width: number, height: number, scale: number): Fitted[] {
  const [dots, named] = [new Taken(), new Taken()];
  for (const node of nodes) dots.add([node.x - node.reach, node.y - node.reach, node.x + node.reach, node.y + node.reach]);
  const fitted: Fitted[] = [];
  const clear = (box: Box) => !named.hits(box) && !covers.some((cover) => box[0] < cover[2] && cover[0] < box[2] && box[1] < cover[3] && cover[1] < box[3]);
  /** The box slid in from the left or right edge, or nothing if it cannot be whole inside the graph. */
  const within = (box: Box): Box | null => {
    if (box[2] - box[0] > width - 2 * margin || box[1] < margin || box[3] > height - margin) return null;
    const slide = box[0] < margin ? margin - box[0] : box[2] > width - margin ? width - margin - box[2] : 0;
    return [box[0] + slide, box[1], box[2] + slide, box[3]];
  };
  // What must be named is placed first, so nothing else is set over it.
  for (const title of [...wanted.filter((one) => one.forced), ...wanted.filter((one) => !one.forced)]) {
    if (title.x < 0 || title.x > width || title.y < 0 || title.y > height || covers.some((cover) => inside(title.x, title.y, cover))) continue;
    const tried = title.was ? [title.was, ...sides.filter((side) => side !== title.was)] : sides;
    // The place that touches nothing; failing that, for a title that may hide dots or must be shown, the place that hides the fewest.
    let [found, least, fewest] = [null as [Side, Box] | null, null as [Side, Box] | null, Infinity];
    for (let ring = 0; ring < (title.keen || title.forced ? 5 : 1) && !found; ring += 1) {
      for (const side of tried) {
        const box = within(titleBox(title, title.words, scale, side, ring));
        if (!box || (!clear(box) && !title.forced)) continue;
        // Its own node is not in its way.
        const hidden = dots.count(box) + (clear(box) ? 0 : 1000);
        if (!hidden) {
          found = [side, box];
          break;
        }
        if (ring < 2 && hidden < fewest) [least, fewest] = [[side, box], hidden];
      }
    }
    const raised = !found && Boolean(least) && Boolean(title.forced || title.leads);
    if (raised) found = least;
    if (!found) continue;
    const [side, box] = found;
    named.add(box);
    fitted.push({ ...title, side, raised, dx: (box[0] + box[2]) / 2 - title.x, dy: box[1] + titleAir.y - title.y });
  }
  return fitted;
}
