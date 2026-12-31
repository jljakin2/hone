// What the graph shows: every source, primitive and atomic essay as a node,
// and the links between them as lines. A tag is never a node.

import { kindPlurals, primitiveKinds } from "@/lib/notes/kinds";

export type PrimitiveKind = (typeof primitiveKinds)[number];

export type Shape = "source" | "primitive" | "essay";

export type GraphItem = {
  id: string;
  shape: Shape;
  /** A primitive's kind, which is the colour of its dot. */
  kind: PrimitiveKind | null;
  /** What it is, in the writer's words: "Idea", "Book", "Atomic essay". */
  label: string;
  title: string;
  /** The source it was taken from, whether or not that source is on the graph. */
  sourceId: string | null;
  tagIds: string[];
  href: string;
  /** Written in Hone, so its place hangs off a piece and not a note. */
  piece: boolean;
  /** An essay written in Hone is linked to it. What one only gathered does not count. */
  essayLinked: boolean;
  /** The writer has said it is to stay without links (decision 0058). */
  leftUnlinked: boolean;
};

export type GraphTag = { id: string; name: string };

/** Two items' ids, each pair once. */
export type GraphLink = readonly [string, string];

export type Graph = {
  items: GraphItem[];
  /** Made between two notes, one with a capture still in the inbox included. */
  links: GraphLink[];
  /** What comes of something else: a primitive and its source, an essay written in Hone and what it uses. */
  ties: GraphLink[];
  tags: GraphTag[];
};

/** Two ids in the order the database keeps a pair. */
export const pairOf = (a: string, b: string): GraphLink => (a < b ? [a, b] : [b, a]);

/** The centre of an item on the graph. */
export type Place = { id: string; x: number; y: number };

/**
 * How far a node reaches from its centre, before the zoom. A primitive is a
 * dot, a source a small square and an atomic essay a hexagon a little larger;
 * each grows with the number of its links, as a note does in Obsidian.
 */
export function radiusOf(shape: Shape, links: number): number {
  const grown = Math.sqrt(links);
  if (shape === "essay") return 6 + Math.min(5, 1.1 * grown);
  if (shape === "source") return 4.2 + Math.min(7, 1.25 * grown);
  return 3.1 + Math.min(5, 1.2 * grown);
}

export type PlacedItem = GraphItem & {
  /** Its number among the items. */
  index: number;
  /** Where it is now: the simulation moves it. */
  x: number;
  y: number;
  /** Whether it came with a place kept from the last visit. */
  placed: boolean;
  r: number;
  /** Its number when all are put in order of weight: the most linked is 0. */
  rank: number;
  /** Everything it is linked to on the graph. */
  near: PlacedItem[];
  /** On the "Not linked yet" list: a primitive with no link but to its own source, and not left so. */
  unlinked: boolean;
  sources: PlacedItem[];
  primitives: PlacedItem[];
  essays: PlacedItem[];
};

/** Joins the items to their kept places, where they have one, and to each other. */
export function placeItems(graph: Graph, places: Place[]): PlacedItem[] {
  const at = new Map(places.map((place) => [place.id, place]));
  const placed = new Map<string, PlacedItem>();
  const partners = new Map<string, string[]>();
  for (const [a, b] of graph.links) {
    partners.set(a, [...(partners.get(a) ?? []), b]);
    partners.set(b, [...(partners.get(b) ?? []), a]);
  }
  for (const item of graph.items) {
    const place = at.get(item.id);
    placed.set(item.id, {
      ...item,
      index: placed.size,
      x: place?.x ?? 0,
      y: place?.y ?? 0,
      placed: Boolean(place),
      r: 0,
      rank: 0,
      near: [],
      unlinked: Boolean(item.kind) && !item.leftUnlinked && !item.essayLinked && !partners.get(item.id)?.some((other) => other !== item.sourceId),
      sources: [],
      primitives: [],
      essays: [],
    });
  }
  const join = (from: PlacedItem, to: PlacedItem) => {
    from.near.push(to);
    (to.shape === "source" ? from.sources : to.shape === "essay" ? from.essays : from.primitives).push(to);
  };
  // One line for each pair, however many ways the two are tied.
  const pairs = new Map([...graph.links, ...graph.ties].map((pair) => [pair.join(), pair]));
  for (const [a, b] of pairs.values()) {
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
  [...items].sort(byWeight).forEach((item, rank) => {
    item.rank = rank;
  });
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

export const filters = ["unlinked", "unused", "ripe", "empty"] as const;
export type Filter = (typeof filters)[number];

export const filterLabels: Record<Filter, string> = {
  unlinked: "Not linked yet",
  unused: "Not in an atomic essay",
  ripe: "Many links, no atomic essay",
  empty: "Empty sources",
};

/** How many links, its own source not counted, are many for a primitive. */
const manyLinks = 3;

/** Whether an item stays at full strength under a filter. */
export function passes(filter: Filter, item: PlacedItem): boolean {
  if (filter === "unlinked") return item.unlinked;
  if (filter === "unused") return item.shape === "primitive" && !item.essays.length;
  if (filter === "ripe") return passes("unused", item) && item.near.filter((one) => one.id !== item.sourceId).length >= manyLinks;
  return item.shape === "source" && !item.primitives.length;
}
