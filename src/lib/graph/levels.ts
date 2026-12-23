import { byWeight, type Layer, layerOf, type PlacedItem } from "./graph";

// The graph read from far off, the way a map groups its markers: nodes too
// close to tell apart at a zoom merge into one cluster with a count, and split
// again on the way in. Each level is made from the one before it, so a cluster
// only ever splits into what it held. A cluster sits on its most linked item,
// which never moves, and has no name of its own.

/** From this zoom in, every node stands alone: big enough to be told apart, and none overlaps. */
export const alone = 0.62;
/** One press of the zoom goes this much further in or out, which is two levels of the clusters. */
export const stride = 1.5;
const levelStride = Math.sqrt(stride);
/** The least distance on screen between two clusters of a level, in pixels. */
export const spacing = 74;

export type Cluster = {
  x: number;
  y: number;
  /** The most linked item in it, where it sits. */
  lead: PlacedItem;
  items: PlacedItem[];
  /** How many of each sort it holds, in the order of the layers. */
  mix: [Layer, number][];
  /** Its items are linked to nothing: a block of the field. */
  loose: boolean;
  /** For a block of the field: how far its middle is from the nearest other block's. */
  room?: number;
};

export type Level = {
  /** Used from this zoom up to the next level's. */
  zoom: number;
  clusters: Cluster[];
  /** Each item's cluster, by the item's number. */
  of: Int32Array;
  /** The lines between clusters, each with how many links it stands for. */
  lines: { a: number; b: number; count: number }[];
};

function clusterOf(items: PlacedItem[], loose: boolean, at?: { x: number; y: number; lead?: PlacedItem }): Cluster {
  const lead = at?.lead ?? (items.length === 1 ? items[0] : [...items].sort(byWeight)[0]);
  const counts = new Map<Layer, number>();
  for (const item of items) counts.set(layerOf(item), (counts.get(layerOf(item)) ?? 0) + 1);
  return {
    x: at?.x ?? lead.x,
    y: at?.y ?? lead.y,
    lead,
    items,
    mix: [...counts],
    loose,
  };
}

function levelOf(zoom: number, clusters: Cluster[], size: number): Level {
  const of = new Int32Array(size).fill(-1);
  clusters.forEach((cluster, at) => {
    for (const item of cluster.items) of[item.index] = at;
  });
  const counts = new Map<number, number>();
  for (const cluster of clusters) {
    for (const item of cluster.items) {
      for (const other of item.near) {
        const [a, b] = [of[item.index], of[other.index]];
        // Each link is met from both ends: counted from the lower.
        if (a < 0 || b < 0 || a >= b) continue;
        counts.set(a * clusters.length + b, (counts.get(a * clusters.length + b) ?? 0) + 1);
      }
    }
  }
  return {
    zoom,
    clusters,
    of,
    lines: [...counts].map(([key, count]) => ({
      a: Math.floor(key / clusters.length),
      b: key % clusters.length,
      count,
    })),
  };
}

/**
 * Every level of the graph, the closest first. `items` are the nodes that are
 * switched on; `size` is how many there are in all, for the numbering.
 */
export function buildLevels(items: PlacedItem[], size: number, least: number): Level[] {
  // Loose is a fact about the whole graph: switching a layer off empties no node into the field.
  const isLoose = (item: PlacedItem) => !item.near.length;
  const linked = items.filter((item) => !isLoose(item));
  const blocks = new Map<Layer, PlacedItem[]>();
  for (const item of items) if (isLoose(item)) blocks.set(layerOf(item), [...(blocks.get(layerOf(item)) ?? []), item]);
  const fieldApart = [...blocks.values()].flat().map((item) => clusterOf([item], true));
  const fieldMerged = [...blocks.values()].map((block) => {
    const [xs, ys] = [block.map((item) => item.x), block.map((item) => item.y)];
    return clusterOf(block, true, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
  });
  for (const block of fieldMerged) block.room = Math.min(...fieldMerged.map((other) => (other === block ? Infinity : Math.hypot(other.x - block.x, other.y - block.y))));

  let merged = linked.map((item) => clusterOf([item], false));
  const levels = [levelOf(alone, [...merged, ...fieldApart], size)];
  for (let zoom = alone / levelStride; levels[levels.length - 1].zoom > least; zoom /= levelStride) {
    const within = (spacing / zoom) ** 2;
    const order = [...merged].sort((a, b) => b.items.length - a.items.length || byWeight(a.lead, b.lead));
    const taken = new Set<Cluster>();
    const next: Cluster[] = [];
    for (const centre of order) {
      if (taken.has(centre)) continue;
      taken.add(centre);
      const held = [centre];
      for (const other of order) {
        if (taken.has(other) || (other.x - centre.x) ** 2 + (other.y - centre.y) ** 2 > within) continue;
        taken.add(other);
        held.push(other);
      }
      next.push(
        held.length === 1
          ? centre
          : clusterOf(
              held.flatMap((one) => one.items),
              false,
              centre,
            ),
      );
    }
    merged = next;
    levels.push(levelOf(zoom, [...merged, ...fieldMerged], size));
  }
  return levels;
}

/** The level a zoom is drawn at. */
export function levelAt(levels: Level[], zoom: number): number {
  let at = 0;
  while (at < levels.length - 1 && zoom < levels[at].zoom) at += 1;
  return at;
}
