import { byWeight, type PlacedItem } from "./graph";
import type { Cluster } from "./levels";

// Titles on the graph work like place names on a map: the most linked come
// first, each sits under its own node, none may touch another title or a
// node, and one that does not fit is left out, never squeezed.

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

/** Boxes on a coarse grid, so asking whether one is free looks only at its neighbours. */
function ground() {
  const cell = 96;
  const cells = new Map<number, Box[]>();
  const over = (box: Box, each: (key: number) => boolean | void) => {
    for (let column = Math.floor(box[0] / cell); column <= Math.floor(box[2] / cell); column += 1) {
      for (let row = Math.floor(box[1] / cell); row <= Math.floor(box[3] / cell); row += 1) {
        if (each(column * 73856093 + row * 19349663)) return true;
      }
    }
    return false;
  };
  return {
    add(box: Box) {
      over(box, (key) => void (cells.get(key)?.push(box) ?? cells.set(key, [box])));
    },
    isTaken: (box: Box) => over(box, (key) => cells.get(key)?.some((other) => box[0] < other[2] && other[0] < box[2] && box[1] < other[3] && other[1] < box[3])),
  };
}

/**
 * The titles that fit at a zoom. `marks` are the nodes drawn, each with its
 * size on screen. `ask.named` gives the item a node is named for, or none;
 * `ask.solid` says which nodes are in a title's way; `ask.always` is named
 * whatever is in its way. A title goes under its node, or over it if only
 * that is free.
 */
export function fitNames(
  marks: { cluster: Cluster; size: number }[],
  zoom: number,
  wordsOf: (item: PlacedItem) => Words,
  ask: { most: number; named: (cluster: Cluster) => PlacedItem | null; solid: (cluster: Cluster) => boolean; always?: Cluster | null },
): Name[] {
  const taken = ground();
  for (const { cluster, size } of marks) if (ask.solid(cluster)) taken.add([cluster.x * zoom - size, cluster.y * zoom - size, cluster.x * zoom + size, cluster.y * zoom + size]);
  const boxOf = (cluster: Cluster, size: number, words: Words, over: boolean): Box => {
    const tall = words.lines.length * nameLeading;
    const [x, top] = [cluster.x * zoom, cluster.y * zoom + (over ? -size - drop - tall : size + drop)];
    return [x - words.width / 2 - 4, top - 1, x + words.width / 2 + 4, top + tall + 2];
  };
  const name = (cluster: Cluster, item: PlacedItem, size: number, words: Words, over: boolean): Name => ({
    key: item.id,
    x: cluster.x,
    y: cluster.y,
    drop: over ? -size - drop - words.lines.length * nameLeading : size + drop,
    words,
  });

  const names: Name[] = [];
  const wanted = marks.flatMap(({ cluster, size }) => {
    const item = ask.named(cluster);
    return item ? [{ cluster, size, item }] : [];
  });
  const forced = wanted.find((one) => one.cluster === ask.always);
  if (forced) {
    const words = wordsOf(forced.item);
    taken.add(boxOf(forced.cluster, forced.size, words, false));
    names.push(name(forced.cluster, forced.item, forced.size, words, false));
  }
  wanted.sort((a, b) => byWeight(a.item, b.item));
  for (const { cluster, size, item } of wanted) {
    if (names.length >= ask.most) break;
    if (cluster === ask.always) continue;
    const words = wordsOf(item);
    for (const over of [false, true]) {
      const box = boxOf(cluster, size, words, over);
      if (taken.isTaken(box)) continue;
      taken.add(box);
      names.push(name(cluster, item, size, words, over));
      break;
    }
  }
  return names;
}
