import { byWeight, type Layer, layerOf, layers, type PlacedItem } from "./graph";

// The graph read the way a map is. From far off there are only landmarks:
// what sits close together is one block with a count. On the way in the
// blocks split, the most linked items first, as a map names its cities before
// its villages. The landmarks are the atomic essays and the most used
// sources: they stand alone at every zoom, and the far view is those, named,
// with the rest as a few large blocks between them. Lines have a rank as roads have a class, and a rank is drawn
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
export const spacing = 80;
/** The far view, of landmarks and no lines, runs to this many times the zoom that shows the whole graph. */
const farReach = 1.1;
/** How many sources are landmarks. */
const mostSources = 8;
/** The least a landmark is drawn, from its middle, in pixels. */
export const landmarkSize = { essay: 12, source: 10 };
/** The far view's blocks: how many at most, and how far one reaches on screen. */
const mostBlocks = 14;
const blockReach = (count: number) => Math.min(40, Math.max(16, 12 + 2.6 * Math.sqrt(count)));
/** The list of what is linked to nothing: a mark's reach and the step from one row to the next, in pixels. */
export const rowSize = 8;
const rowStep = 26;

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
  const leaving = rise(whole * farReach, whole * 1.32);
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
  /** An atomic essay or a much used source standing alone: never drawn smaller than `landmarkSize`. */
  landmark?: boolean;
  /** For a block of the far view: how far it reaches from its middle, on the graph. */
  reach?: number;
  /** A row of the list of what is linked to nothing: one sort, with its count beside it. */
  row?: boolean;
};

export type Level = {
  /** Used from this zoom up to the next level's. */
  zoom: number;
  clusters: Cluster[];
  /** Each item's cluster, by the item's number. */
  of: Int32Array;
  /** The lines between clusters, each with how many links it stands for. */
  lines: { a: number; b: number; count: number; rank: Rank }[];
  /** The far view: landmarks and blocks, no line of its own. */
  far?: boolean;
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

/** The landmarks, the first the one to show before the rest: atomic essays by how many primitives they use, then the most used sources. */
function landmarksOf(linked: PlacedItem[]): PlacedItem[] {
  const most = (a: PlacedItem, b: PlacedItem) => b.primitives.length - a.primitives.length || byWeight(a, b);
  const sources = linked.filter((item) => item.shape === "source" && item.primitives.length >= 3).sort(most);
  return [...linked.filter((item) => item.shape === "essay").sort(most), ...sources.slice(0, mostSources)];
}

/**
 * Sizes by count: what stands for so many items reaches this far for each, so
 * its area is in proportion to them. `mass` is the reach of one item, in
 * pixels, and 0 when sizes are by links.
 */
const massReach = (count: number, mass: number) => Math.max(7, mass * Math.sqrt(count));
/** Sizes by count hold from far off through the highways, and give way to sizes by links where the streets come in. */
const massShare = (zoom: number) => Math.min(1, Math.max(0, (0.56 - zoom) / 0.14));

/** How far a landmark reaches on screen at a zoom, in pixels: by its links, or by the primitives a source gave or an atomic essay uses. */
function landmarkReach(item: PlacedItem, zoom: number, mass: number): number {
  const links = Math.max(item.r * zoom, item.shape === "essay" ? landmarkSize.essay : landmarkSize.source);
  return links + (massReach(item.primitives.length, mass) - links) * (mass ? massShare(zoom) : 0);
}

/** How far a mark reaches from its middle on screen, in pixels. */
export function sizeOf(cluster: Cluster, zoom: number, mass: number): number {
  // A row of the list of what is linked to nothing is a mark of one size, whatever it counts.
  if (cluster.row) return rowSize;
  if (cluster.reach) return cluster.reach * zoom;
  if (cluster.items.length === 1) return cluster.landmark ? landmarkReach(cluster.lead, zoom, mass) : Math.max(cluster.lead.r * zoom, 4.5);
  const links = reachOf(cluster.items.length);
  return links + (massReach(cluster.items.length, mass) - links) * (mass ? massShare(zoom) : 0);
}

/** The landmarks with room to stand alone at a zoom: where two would touch, the lesser waits. */
function standing(landmarks: PlacedItem[], zoom: number, mass: number): Set<PlacedItem> {
  const stood: PlacedItem[] = [];
  for (const item of landmarks) {
    if (stood.every((other) => Math.hypot(other.x - item.x, other.y - item.y) * zoom >= landmarkReach(item, zoom, mass) + landmarkReach(other, zoom, mass) + 2)) stood.push(item);
  }
  return new Set(stood);
}

/**
 * The far view at the zoom that shows the whole graph: each landmark alone,
 * and everything else in a few large blocks, each set in the clear between
 * the landmarks and no larger than the room it has there.
 */
function farClusters(linked: PlacedItem[], landmarks: PlacedItem[], whole: number, mass: number): Cluster[] {
  const stood = standing(landmarks, whole, mass);
  const rest = linked.filter((item) => !stood.has(item));
  const alone = [...stood].map((item) => ({
    ...clusterOf([item], false),
    landmark: true,
  }));
  if (!rest.length) return alone;

  // The blocks' middles start far apart, the first on the most linked item, and settle on the middle of what is nearest each.
  const seeds = [[...rest].sort(byWeight)[0]].map(({ x, y }) => ({ x, y }));
  const away = (item: { x: number; y: number }, from: { x: number; y: number }) => (item.x - from.x) ** 2 + (item.y - from.y) ** 2;
  const nearest = (item: PlacedItem) => seeds.reduce((best, seed, at) => (away(item, seed) < away(item, seeds[best]) ? at : best), 0);
  const wanted = Math.min(mostBlocks, rest.length, Math.max(1, Math.round(Math.sqrt(rest.length) / 1.8)));
  while (seeds.length < wanted) {
    const next = rest.reduce((best, item) => (away(item, seeds[nearest(item)]) > away(best, seeds[nearest(best)]) ? item : best));
    seeds.push({ x: next.x, y: next.y });
  }
  let groups: PlacedItem[][] = [];
  for (let turn = 0; turn < 12; turn += 1) {
    groups = seeds.map(() => []);
    for (const item of rest) groups[nearest(item)].push(item);
    groups.forEach((group, at) => {
      if (group.length)
        seeds[at] = {
          x: group.reduce((sum, item) => sum + item.x, 0) / group.length,
          y: group.reduce((sum, item) => sum + item.y, 0) / group.length,
        };
    });
  }

  const blocks = groups.flatMap((group, at) => {
    if (!group.length) return [];
    const want = blockReach(group.length);
    const clear = (spot: { x: number; y: number }) => Math.min(...[...stood].map((item) => Math.hypot(item.x - spot.x, item.y - spot.y) * whole - landmarkReach(item, whole, mass) - 6), Infinity);
    // In the clear of the landmarks, as near the middle of what it holds as that allows.
    const score = (spot: { x: number; y: number }) => Math.min(clear(spot), want) - 0.2 * Math.sqrt(away(spot, seeds[at])) * whole;
    const spot = [seeds[at], ...group].reduce((best, one) => (score(one) > score(best) ? one : best));
    return [
      {
        ...clusterOf(group, false, { x: spot.x, y: spot.y }),
        // By count a block is the size of what it holds, whatever room it has; by links it is no larger than its room.
        reach: (mass ? massReach(group.length, mass) : Math.max(14, Math.min(want, clear(spot)))) / whole,
      },
    ];
  });
  // Two blocks that would touch both draw in.
  for (const block of mass ? [] : blocks) {
    for (const other of blocks) {
      const gap = Math.hypot(other.x - block.x, other.y - block.y) - 8 / whole;
      if (other !== block && gap < block.reach + other.reach)
        [block.reach, other.reach] = [Math.max(12 / whole, (block.reach * gap) / (block.reach + other.reach)), Math.max(12 / whole, (other.reach * gap) / (block.reach + other.reach))];
    }
  }
  return [...blocks, ...alone];
}

/**
 * Every level of the graph, the closest first. `items` are the nodes that are
 * switched on; `size` is how many there are in all, for the numbering; `whole`
 * is the zoom that shows the whole graph, where the far view is used; `corner`
 * is the top left of the field of what is linked to nothing; `mass` is the
 * reach of one item when sizes are by count, and 0 when they are by links.
 */
export function buildLevels(items: PlacedItem[], size: number, least: number, whole: number, corner: { x: number; y: number }, mass: number): Level[] {
  // Loose is a fact about the whole graph: switching a layer off empties no node into the field.
  const isLoose = (item: PlacedItem) => !item.near.length;
  const linked = items.filter((item) => !isLoose(item));
  const landmarks = landmarksOf(linked);
  const isLandmark = new Set(landmarks);
  const loose = items.filter(isLoose);
  const fieldApart = loose.map((item) => clusterOf([item], true));
  // Far off, the field is a list: one row for each sort, a mark of its shape and its count, at the field's corner.
  const sorts = layers.map((layer) => loose.filter((item) => layerOf(item) === layer)).filter((block) => block.length);
  const rowsAt = (zoom: number) =>
    sorts.map((block, at) => ({
      ...clusterOf(block, true, {
        x: corner.x + rowSize / zoom,
        y: corner.y + (rowStep * (at + 0.5)) / zoom,
      }),
      row: true,
    }));

  const single = (item: PlacedItem): Cluster => ({
    ...clusterOf([item], false),
    landmark: isLandmark.has(item),
  });
  let merged = linked.map(single);
  const levels = [levelOf(alone, [...merged, ...fieldApart], size)];
  const far = whole < alone ? whole * farReach : 0;
  for (let zoom = alone / levelStride; levels[levels.length - 1].zoom > Math.max(least, far); zoom /= levelStride) {
    const within = (spacing / zoom) ** 2;
    const stood = standing(landmarks, zoom, mass);
    const stands = (cluster: Cluster) => cluster.items.length === 1 && (standsFrom(cluster.lead) <= zoom || stood.has(cluster.lead));
    const order = [...merged].sort((a, b) => b.items.length - a.items.length || byWeight(a.lead, b.lead));
    const taken = new Set<Cluster>();
    let held: Cluster[][] = [];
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
    const countOf = (group: Cluster[]) => group.reduce((sum, one) => sum + one.items.length, 0);
    const next: Cluster[] = [];
    // A count of two or three says nothing: such a group is drawn as its items where they can be told apart, and otherwise joins the larger block beside it.
    const large = held.filter((group) => countOf(group) > 3);
    held = held.filter((group) => {
      if (group.length === 1 || countOf(group) > 3) return true;
      const beside = group.some((one) => one.lead.r * zoom < 5) ? large.find((other) => Math.hypot(other[0].x - group[0].x, other[0].y - group[0].y) * zoom < spacing * 1.6) : null;
      if (beside) beside.push(...group);
      else next.push(...group.flatMap((one) => (one.items.length === 1 ? [one] : one.items.map(single))));
      return false;
    });
    // An item that would stand alone under a cluster's block has no room yet: it stays in the cluster. A landmark stands all the same.
    for (const one of order) {
      if (taken.has(one)) continue;
      const under = stood.has(one.lead)
        ? null
        : held.find((group) => {
            const count = countOf(group);
            return count > 1 && Math.hypot(group[0].x - one.x, group[0].y - one.y) * zoom < reachOf(count) + one.lead.r * zoom + 4;
          });
      if (under) under.push(one);
      else next.push(one);
    }
    for (const group of held)
      next.push(
        group.length === 1
          ? group[0]
          : clusterOf(
              group.flatMap((one) => one.items),
              false,
              group[0],
            ),
      );
    merged = next;
    // The last of them is used from where the far view ends.
    levels.push(levelOf(Math.max(zoom, far), [...merged, ...rowsAt(Math.max(zoom, far))], size));
  }
  if (far)
    levels.push({
      ...levelOf(0, [...farClusters(linked, landmarks, whole, mass), ...rowsAt(whole)], size),
      far: true,
    });
  return levels;
}

/** The level a zoom is drawn at. */
export function levelAt(levels: Level[], zoom: number): number {
  let at = 0;
  while (at < levels.length - 1 && zoom < levels[at].zoom) at += 1;
  return at;
}
