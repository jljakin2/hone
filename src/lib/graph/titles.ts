// Titles sit under their nodes in small grey type, as in Obsidian, with what
// Obsidian lacks: they come out by weight as the zoom grows, the most linked
// first, and one is left out rather than set over another title or a node.

import type { PlacedItem } from "./graph";

/** Never smaller: a title is for reading. */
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
 * linked a step in, and every one by the time the graph is close.
 */
export const titleFrom = (rank: number, count: number) => 0.7 + 1.6 * Math.sqrt(rank / Math.max(1, count));

export type Box = [left: number, top: number, right: number, bottom: number];

/** A node on the screen: its middle, and how far it reaches. */
export type Spot = { item: PlacedItem; x: number; y: number; reach: number };

export type Wanted = Spot & {
  words: Words;
  /** Named whatever is under it: what is pointed at or picked. */
  forced?: boolean;
};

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
 * Of the titles wanted, those that fit, the first asked for first. A title is
 * centred under its node and never lies over another title, a panel, or a node
 * with more links than its own; a small dot may sit behind the words of a
 * weightier neighbour, as on a map a village does behind a city's name. One
 * that would be cut by the edge of the screen is left out.
 */
export function fitTitles(wanted: Wanted[], nodes: Spot[], covers: Box[], width: number, height: number): Wanted[] {
  const taken = new Taken();
  for (const cover of covers) taken.add(cover, always);
  for (const node of nodes) taken.add([node.x - node.reach, node.y - node.reach, node.x + node.reach, node.y + node.reach], node.item.rank);
  const fitted: Wanted[] = [];
  for (const title of wanted) {
    const half = title.words.width / 2 + 3;
    const top = title.y + title.reach + gap;
    const box: Box = [title.x - half, top - 1, title.x + half, top + title.words.lines.length * titleLeading];
    if (box[0] < 2 || box[2] > width - 2 || box[1] < 2 || box[3] > height - 2) continue;
    if (taken.hits(box, title.forced ? always + 0.5 : title.item.rank)) continue;
    taken.add(box, always);
    fitted.push(title);
  }
  return fitted;
}
