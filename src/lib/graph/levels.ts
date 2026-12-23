import { byWeight, type Layer, layerOf, type PlacedItem } from "./graph";

// The graph read the way a map is. From far off there are only landmarks:
// what sits close together is one block with a count. On the way in the
// blocks split, the most linked items first, as a map names its cities before
// its villages. Lines have a rank as roads have a class, and a rank is drawn
// only from the zoom where it can be read (see `strengthOf`). Each level is
// made from the one before it, so a cluster only ever splits into what it
// held. A cluster sits on its most linked item, which never moves, and has no
// name of its own.

/** From this zoom in, every node stands alone. */
export const alone = 0.9;
/** One press of the zoom goes this much further in or out, which is two levels of the clusters. */
export const stride = 1.5;
const levelStride = Math.sqrt(stride);
/** The least distance on screen between two clusters of a level, in pixels. */
export const spacing = 74;

/** The zoom from which an item is its own block whatever is beside it: the more it is linked, the sooner. */
function standsFrom(item: PlacedItem): number {
  const links = item.near.length;
  if (item.shape === "essay") return 0.38;
  if (links >= 6 || (item.shape === "source" && links >= 4)) return 0.48;
  if (links >= 3 || item.shape === "source") return 0.58;
  return links === 2 ? 0.72 : alone;
}

/** How far a cluster of so many items reaches from its middle on screen, in pixels. */
export const reachOf = (count: number) => Math.min(spacing * 0.42, Math.max(13, 9 + 3.4 * Math.sqrt(count)));

/**
 * A line's rank. A highway is the links between two places bundled into one,
 * heavier the more it carries. A street joins two well linked items, or an
 * atomic essay or a source to one of its primitives. An alley is any other link.
 */
export type Rank = "highway" | "street" | "alley";

/**
 * How strongly a rank of line is drawn at a zoom, from 0 to 1. `whole` is the
 * zoom that shows the whole graph: there no line is drawn. Highways come a
 * little way in from it, streets where well linked items stand alone, alleys
 * where every item does.
 */
export function strengthOf(rank: Rank, zoom: number, whole: number): number {
  // A graph small enough to open with every item alone has no far view to keep clear.
  if (whole >= alone) return 1;
  const rise = (from: number, to: number) => Math.min(1, Math.max(0, (zoom - from) / (to - from)));
  const leaving = rise(whole * 1.1, whole * 1.32);
  if (rank === "highway") return leaving;
  return Math.min(leaving, rank === "street" ? rise(0.5, 0.6) : rise(0.76, alone));
}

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
  lines: { a: number; b: number; count: number; rank: Rank }[];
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
    lines: [...counts].map(([key, count]) => {
      const [a, b] = [Math.floor(key / clusters.length), key % clusters.length];
      const [one, other] = [clusters[a], clusters[b]];
      let rank: Rank = "alley";
      if (one.items.length > 1 || other.items.length > 1) rank = count > 1 ? "highway" : "street";
      else if (one.lead.shape !== "primitive" || other.lead.shape !== "primitive" || Math.min(one.lead.near.length, other.lead.near.length) >= 3) rank = "street";
      return { a, b, count, rank };
    }),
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
    const stands = (cluster: Cluster) => cluster.items.length === 1 && standsFrom(cluster.lead) <= zoom;
    const order = [...merged].sort((a, b) => b.items.length - a.items.length || byWeight(a.lead, b.lead));
    const taken = new Set<Cluster>();
    const held: Cluster[][] = [];
    for (const centre of order) {
      if (taken.has(centre) || stands(centre)) continue;
      taken.add(centre);
      const group = [centre];
      for (const other of order) {
        if (taken.has(other) || stands(other) || (other.x - centre.x) ** 2 + (other.y - centre.y) ** 2 > within) continue;
        taken.add(other);
        group.push(other);
      }
      held.push(group);
    }
    // An item that would stand alone under a cluster's block has no room yet: it stays in the cluster.
    const next: Cluster[] = [];
    for (const single of order) {
      if (taken.has(single)) continue;
      const under = held.find((group) => {
        const count = group.reduce((sum, one) => sum + one.items.length, 0);
        return count > 1 && Math.hypot(group[0].x - single.x, group[0].y - single.y) * zoom < reachOf(count) + single.lead.r * zoom + 4;
      });
      if (under) under.push(single);
      else next.push(single);
    }
    for (const group of held) next.push(group.length === 1 ? group[0] : clusterOf(group.flatMap((one) => one.items), false, group[0]));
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
