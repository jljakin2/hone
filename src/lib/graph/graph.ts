// What the map shows: every source, primitive and atomic essay, and the links
// between them. A tag is never an item; it names a part of the map.

export type Shape = "source" | "primitive" | "essay";

export type GraphItem = {
  id: string;
  shape: Shape;
  /** What it is, in the writer's words: "Idea", "Book", "Atomic essay". */
  label: string;
  title: string;
  tagIds: string[];
  href: string;
  /** Written in Hone, so its place hangs off a piece and not a note. */
  piece: boolean;
  /** Linked to anything at all, a capture still in the inbox included. */
  linked: boolean;
};

export type GraphTag = { id: string; name: string };

/** Two items' ids, each pair once. */
export type GraphLink = readonly [string, string];

export type Graph = { items: GraphItem[]; links: GraphLink[]; tags: GraphTag[] };

/** Where an item sits, and the tag whose region it is in: null among items that share no tag. */
export type Place = { id: string; regionId: string | null; x: number; y: number };

export type PlacedItem = GraphItem & {
  x: number;
  y: number;
  regionId: string | null;
  /** Everything it is linked to on the map. */
  near: PlacedItem[];
  sources: PlacedItem[];
  primitives: PlacedItem[];
  essays: PlacedItem[];
};

/** Joins the items that have a place to their places and to each other. */
export function placeItems(graph: Graph, places: Place[]): PlacedItem[] {
  const at = new Map(places.map((place) => [place.id, place]));
  const placed = new Map<string, PlacedItem>();
  for (const item of graph.items) {
    const place = at.get(item.id);
    if (!place) continue;
    placed.set(item.id, { ...item, x: place.x, y: place.y, regionId: place.regionId, near: [], sources: [], primitives: [], essays: [] });
  }
  const join = (from: PlacedItem, to: PlacedItem) => {
    from.near.push(to);
    (to.shape === "source" ? from.sources : to.shape === "essay" ? from.essays : from.primitives).push(to);
  };
  for (const [a, b] of graph.links) {
    const [one, other] = [placed.get(a), placed.get(b)];
    if (!one || !other) continue;
    join(one, other);
    join(other, one);
  }
  const items = [...placed.values()];
  for (const item of items) {
    for (const list of [item.near, item.sources, item.primitives, item.essays]) list.sort(byWeight);
  }
  return items;
}

/** The most connected first; among equals, atomic essays, then sources, then by title. */
export function byWeight(a: PlacedItem, b: PlacedItem): number {
  const rank = { essay: 0, source: 1, primitive: 2 };
  return b.near.length - a.near.length || rank[a.shape] - rank[b.shape] || a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1);
}

export const filters = ["everything", "unlinked", "unused", "empty"] as const;
export type Filter = (typeof filters)[number];

export const filterLabels: Record<Filter, string> = {
  everything: "Everything",
  unlinked: "Linked to nothing",
  unused: "Not in an atomic essay",
  empty: "Empty sources",
};

/** Whether an item stays bright under a filter. */
export function passes(filter: Filter, item: PlacedItem): boolean {
  if (filter === "unlinked") return !item.linked;
  if (filter === "unused") return item.shape === "primitive" && !item.essays.length;
  if (filter === "empty") return item.shape === "source" && !item.primitives.length;
  return true;
}

