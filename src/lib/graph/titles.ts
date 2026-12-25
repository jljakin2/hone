// Titles sit under their nodes in small grey type, as in Obsidian: always
// directly under, centred, and nowhere else. What Obsidian lacks is that none
// lies over another or over a node: they come out by weight as the zoom
// grows, the most linked first, and one with no room under its node waits for
// a closer zoom. Close in every node is named: one whose whole title has no
// room there is cut short to what has.

import type { PlacedItem } from "./graph";

/** Never smaller: a title is for reading. It grows with the zoom, by `scale`. */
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
};

/** A title that has its place: how far under the middle of its node its top edge is. */
export type Fitted = Wanted & { dy: number };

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

/** Where a title of these words lies under a node, with a little air round it. */
export function titleBox({ x, y, reach }: Pick<Spot, "x" | "y" | "reach">, words: Words, scale: number): Box {
  const half = (words.width * scale) / 2 + 3;
  const top = y + reach + gap;
  return [x - half, top - 1, x + half, top + words.lines.length * titleLeading * scale];
}

/** The same title with less of it: two lines made one, then a letter at a time. Nothing, once only two letters are left. */
function shorter(words: Words, measure: (text: string) => number): Words | null {
  const whole = words.lines[0].replace(/…$/, "");
  const line = words.lines.length === 1 ? whole.slice(0, -1).trimEnd() : whole;
  if (line.length < 2) return null;
  return { lines: [`${line}…`], width: measure(`${line}…`) };
}

/**
 * Of the titles wanted, those that fit, the first asked for first. A title is
 * only ever directly under its own node. It is shown if, there, it touches no
 * title already shown and no other node; otherwise it is left out, and comes
 * when the graph is closer. One whose node is off the screen or under a panel
 * is not shown. What is pointed at or picked is named whatever lies under its
 * title. `scale` is how much larger than `titleSize` the titles are set. With
 * `measure`, as when every node is to be named, a title with no room is cut
 * short until it has.
 */
export function fitTitles(wanted: Wanted[], nodes: Spot[], covers: Box[], width: number, height: number, scale: number, measure?: (text: string) => number): Fitted[] {
  const taken = new Taken();
  for (const node of nodes) taken.add([node.x - node.reach, node.y - node.reach, node.x + node.reach, node.y + node.reach]);
  const fitted: (Fitted & { box: Box })[] = [];
  const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  /** The most of a title that has room, or nothing. */
  const fit = (title: Wanted): [Words, Box] | null => {
    let words: Words | null = title.words;
    for (;;) {
      const box = titleBox(title, words, scale);
      if (title.forced || !taken.hits(box)) return [words, box];
      words = measure ? shorter(words, measure) : null;
      if (!words) return null;
    }
  };
  for (const title of wanted) {
    if (title.x < 0 || title.x > width || title.y < 0 || title.y > height || covers.some((cover) => inside(title.x, title.y, cover))) continue;
    let found = fit(title);
    if (!found && measure) {
      // Every node is to be named, and a title beside this one runs under it: that one gives way, cut short to leave room for the least of this.
      let least = title.words;
      for (let less = shorter(least, measure); less; less = shorter(least, measure)) least = less;
      const room = titleBox(title, least, scale);
      for (const other of fitted) {
        if (other.forced) continue;
        let cut: Words | null = other.words;
        while (cut && hit(titleBox(other, cut, scale), room)) cut = shorter(cut, measure);
        if (!cut || cut === other.words) continue;
        other.words = cut;
        // Its box is made smaller where it is kept, so it is still found by where it was.
        other.box.splice(0, 4, ...titleBox(other, cut, scale));
      }
      found = fit(title);
    }
    if (!found) continue;
    taken.add(found[1]);
    fitted.push({ ...title, words: found[0], dy: title.reach + gap, box: found[1] });
  }
  return fitted;
}
