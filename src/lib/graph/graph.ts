// What the board shows: every source, primitive and atomic essay, and the
// links between them. A tag is never an object on it.

import type { primitiveKinds } from "@/lib/notes/kinds";

export type PrimitiveKind = (typeof primitiveKinds)[number];

export type Shape = "source" | "primitive" | "essay";

export type GraphItem = {
  id: string;
  shape: Shape;
  /** A primitive's kind, which is the colour of its sticky. */
  kind: PrimitiveKind | null;
  /** What it is, in the writer's words: "Idea", "Book", "Atomic essay". */
  label: string;
  title: string;
  /** The first lines of a primitive, read when the board is close. */
  opening: string;
  /** The source a primitive was taken from, when that source is on the board. */
  sourceId: string | null;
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

export type Graph = {
  items: GraphItem[];
  links: GraphLink[];
  tags: GraphTag[];
};

/** The top left corner of an item on the board. */
export type Place = { id: string; x: number; y: number };

// A sticky is square; a source is a card three stickies wide; an atomic essay
// is an index card, wider than tall. Stickies sit `gap` apart.
export const gap = 14;
export const sizes: Record<Shape, { width: number; height: number }> = {
  primitive: { width: 136, height: 136 },
  source: { width: 436, height: 96 },
  essay: { width: 436, height: 250 },
};

export type PlacedItem = GraphItem & {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Everything it is linked to on the board. */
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
    placed.set(item.id, {
      ...item,
      x: place.x,
      y: place.y,
      ...sizes[item.shape],
      near: [],
      sources: [],
      primitives: [],
      essays: [],
    });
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

/** "1 primitive", "3 atomic essays". */
export function tally(count: number, shape: Shape): string {
  const one = {
    source: "source",
    primitive: "primitive",
    essay: "atomic essay",
  }[shape];
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

export const filters = ["everything", "unlinked", "unused", "empty"] as const;
export type Filter = (typeof filters)[number];

export const filterLabels: Record<Filter, string> = {
  everything: "Everything",
  unlinked: "Linked to nothing",
  unused: "Not in an atomic essay",
  empty: "Empty sources",
};

/** Whether an item stays at full strength under a filter. */
export function passes(filter: Filter, item: PlacedItem): boolean {
  if (filter === "unlinked") return !item.linked;
  if (filter === "unused") return item.shape === "primitive" && !item.essays.length;
  if (filter === "empty") return item.shape === "source" && !item.primitives.length;
  return true;
}
