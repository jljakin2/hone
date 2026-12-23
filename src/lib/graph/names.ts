import { byWeight, type PlacedItem } from "./graph";
import type { Cluster } from "./levels";

// Titles on the graph work like place names on a map: the most linked come
// first, each sits beside its own node, none may touch another title or a
// node, one keeps off the lines where it can, and one that does not fit is
// left out, never squeezed.

/** A title broken into lines, with the width of its widest. */
export type Words = { lines: string[]; width: number };

export const nameSize = 12;
export const nameLeading = 15;
/** The widest a title's line may be, in pixels. */
export const nameWidth = 136;
/** Between a node's edge and its title. */
const drop = 5;

export type Name = {
  /** The id of the item whose title it is. */
  key: string;
  /** The middle of its node, on the graph. */
  x: number;
  y: number;
  /** From there to the top of the title, in pixels: down for a title under its node, up for one over it. */
  drop: number;
  /** From there to the middle of the title, in pixels: 0 unless the title is to one side of its node. */
  shift: number;
  words: Words;
};

/** Breaks a title into at most two lines, the second cut short with an ellipsis if it must be. */
export function breakTitle(title: string, measure: (text: string) => number): Words {
  const lines: string[] = [];
  let line = "";
  const words = title.split(/\s+/).filter(Boolean);
  for (let at = 0; at < words.length; at += 1) {
    const longer = line ? `${line} ${words[at]}` : words[at];
    if (!line || measure(longer) <= nameWidth) {
      line = longer;
      continue;
    }
    if (lines.length === 1) {
      line = `${line} ${words.slice(at).join(" ")}`;
      break;
    }
    lines.push(line);
    line = words[at];
  }
  while (measure(line) > nameWidth && line.length > 1) line = `${line.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
  lines.push(line);
  return { lines, width: Math.max(...lines.map(measure)) };
}

type Box = [left: number, top: number, right: number, bottom: number];
/** A line drawn on the graph, from one end to the other. */
export type Stroke = [x1: number, y1: number, x2: number, y2: number];

/** Whether a line passes through a box. */
function crosses([x1, y1, x2, y2]: Stroke, [left, top, right, bottom]: Box): boolean {
  if (Math.max(x1, x2) < left || Math.min(x1, x2) > right || Math.max(y1, y2) < top || Math.min(y1, y2) > bottom) return false;
  // The part of the line inside each pair of the box's sides in turn.
  let [from, to] = [0, 1];
  for (const [start, by, least, most] of [
    [x1, x2 - x1, left, right],
    [y1, y2 - y1, top, bottom],
  ]) {
    if (by === 0) continue;
    const [one, other] = [(least - start) / by, (most - start) / by];
    [from, to] = [Math.max(from, Math.min(one, other)), Math.min(to, Math.max(one, other))];
  }
  return from <= to;
}

/** Boxes on a coarse grid, so asking whether one is free looks only at its neighbours. A line is kept by the box round it. */
function ground<Kept extends Box | Stroke>(touches: (kept: Kept, box: Box) => boolean) {
  const cell = 96;
  const cells = new Map<number, Kept[]>();
  const over = (box: Box, each: (key: number) => boolean | void) => {
    for (let column = Math.floor(box[0] / cell); column <= Math.floor(box[2] / cell); column += 1) {
      for (let row = Math.floor(box[1] / cell); row <= Math.floor(box[3] / cell); row += 1) {
        if (each(column * 73856093 + row * 19349663)) return true;
      }
    }
    return false;
  };
  return {
    add(kept: Kept, [x1, y1, x2, y2]: Box | Stroke = kept) {
      over([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)], (key) => void (cells.get(key)?.push(kept) ?? cells.set(key, [kept])));
    },
    isTaken: (box: Box) => over(box, (key) => cells.get(key)?.some((kept) => touches(kept, box))),
  };
}

const overlaps = (other: Box, box: Box) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3];

const sides = ["under", "over", "right", "left"] as const;

/**
 * The titles that fit at a zoom. `marks` are the nodes drawn, each with its
 * size on screen, and `strokes` the lines drawn, at that zoom. `ask.named`
 * gives the item a node is named for, or none; `ask.solid` says which nodes
 * are in a title's way; `ask.always` is named whatever is in its way. A title
 * goes under its node, or over it or to one side when that keeps it off a
 * line or is all that is free.
 */
export function fitNames(
  marks: { cluster: Cluster; size: number }[],
  strokes: Stroke[],
  zoom: number,
  wordsOf: (item: PlacedItem) => Words,
  ask: { most: number; named: (cluster: Cluster) => PlacedItem | null; solid: (cluster: Cluster) => boolean; always?: Cluster | null },
): Name[] {
  const taken = ground(overlaps);
  const lined = ground(crosses);
  for (const stroke of strokes) lined.add(stroke);
  for (const { cluster, size } of marks) if (ask.solid(cluster)) taken.add([cluster.x * zoom - size, cluster.y * zoom - size, cluster.x * zoom + size, cluster.y * zoom + size]);
  const fit = (cluster: Cluster, item: PlacedItem, size: number, words: Words, side: (typeof sides)[number]): { name: Name; box: Box } => {
    const tall = words.lines.length * nameLeading;
    const beside = side === "right" || side === "left";
    const shift = beside ? (side === "right" ? 1 : -1) * (size + drop + 2 + words.width / 2) : 0;
    const fall = beside ? -tall / 2 : side === "over" ? -size - drop - tall : size + drop;
    const [x, top] = [cluster.x * zoom + shift, cluster.y * zoom + fall];
    return { name: { key: item.id, x: cluster.x, y: cluster.y, drop: fall, shift, words }, box: [x - words.width / 2 - 4, top - 1, x + words.width / 2 + 4, top + tall + 2] };
  };

  const names: Name[] = [];
  const wanted = marks.flatMap(({ cluster, size }) => {
    const item = ask.named(cluster);
    return item ? [{ cluster, size, item }] : [];
  });
  const forced = wanted.find((one) => one.cluster === ask.always);
  if (forced) {
    const { name, box } = fit(forced.cluster, forced.item, forced.size, wordsOf(forced.item), "under");
    taken.add(box);
    names.push(name);
  }
  wanted.sort((a, b) => byWeight(a.item, b.item));
  for (const { cluster, size, item } of wanted) {
    if (names.length >= ask.most) break;
    if (cluster === ask.always) continue;
    const words = wordsOf(item);
    // The first side that is free and off every line; failing that, the first that is free.
    let best: ReturnType<typeof fit> | null = null;
    for (const side of sides) {
      const tried = fit(cluster, item, size, words, side);
      if (taken.isTaken(tried.box)) continue;
      const clear = !lined.isTaken(tried.box);
      if (clear || !best) best = tried;
      if (clear) break;
    }
    if (!best) continue;
    taken.add(best.box);
    names.push(best.name);
  }
  return names;
}
