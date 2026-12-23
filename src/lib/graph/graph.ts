// What the graph shows: every source, primitive and atomic essay as a node,
// and the links between them as lines. A tag is never a node.

import { kindPlurals, primitiveKinds, type SourceType } from "@/lib/notes/kinds";

export type PrimitiveKind = (typeof primitiveKinds)[number];

export type Shape = "source" | "primitive" | "essay";

export type GraphItem = {
  id: string;
  shape: Shape;
  /** A primitive's kind, which is the colour of its circle. */
  kind: PrimitiveKind | null;
  /** A source's type, which is the glyph on its square. */
  sourceType: SourceType | null;
  /** What it is, in the writer's words: "Idea", "Book", "Atomic essay". */
  label: string;
  title: string;
  /** The source a primitive was taken from, when that source is on the graph. */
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

/** The centre of an item on the graph. */
export type Place = { id: string; x: number; y: number };

/**
 * How far a node reaches from its centre. The three shapes are three sizes of
 * block, and each grows a little with the number of its links.
 */
export function radiusOf(shape: Shape, links: number): number {
  const grown = Math.sqrt(links);
  if (shape === "essay") return 30 + Math.min(8, 2 * grown);
  if (shape === "source") return 21 + Math.min(11, 2.3 * grown);
  return 12 + Math.min(10, 3 * grown);
}

export type PlacedItem = GraphItem & {
  /** Its number among the placed items. */
  index: number;
  x: number;
  y: number;
  r: number;
  /** Everything it is linked to on the graph. */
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
      index: placed.size,
      x: place.x,
      y: place.y,
      r: 0,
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
  for (const item of items) item.r = radiusOf(item.shape, item.near.length);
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

// A layer is one sort of node, switched on and off like a layer of a map:
// sources, atomic essays, and each kind of primitive. Its colour is its token.
export const layers = ["source", "essay", ...primitiveKinds, "plain"] as const;
export type Layer = (typeof layers)[number];

export const layerOf = (item: Pick<GraphItem, "shape" | "kind">): Layer => (item.shape === "primitive" ? (item.kind ?? "plain") : item.shape);

export const layerLabels: Record<Layer, string> = {
  source: kindPlurals.source,
  essay: kindPlurals.atomic_essay,
  idea: kindPlurals.idea,
  question: kindPlurals.question,
  quote: kindPlurals.quote,
  story: kindPlurals.story,
  experiment: kindPlurals.experiment,
  plain: "No kind",
};

export const filters = ["unlinked", "unused", "empty"] as const;
export type Filter = (typeof filters)[number];

export const filterLabels: Record<Filter, string> = {
  unlinked: "Linked to nothing",
  unused: "Not in an atomic essay",
  empty: "Empty sources",
};

/** Whether an item stays at full strength under a filter. */
export function passes(filter: Filter, item: PlacedItem): boolean {
  if (filter === "unlinked") return !item.linked;
  if (filter === "unused") return item.shape === "primitive" && !item.essays.length;
  return item.shape === "source" && !item.primitives.length;
}
