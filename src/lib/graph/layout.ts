import { kindPlurals, primitiveKinds } from "@/lib/notes/kinds";

import { gap, type Graph, type GraphItem, type Place, type PlacedItem, type PrimitiveKind, sizes } from "./graph";

// The board is laid out like a tidy whiteboard: atomic essays in rows along
// the top, each source with its primitives in a block beneath it, the
// primitives with no source beside them by kind, and the sources nothing has
// been taken from in rows of their own. Everything sits on one grid. It is
// worked out once and kept (decision 0041).

const pitch = sizes.primitive.width + gap;
/** Stickies across under a source. */
const across = 3;
/** Between two blocks side by side, and between two essays. */
const gutter = 64;
/** The room over a row for the names read from far out. */
export const lane = 128;
/** The room over a section for its heading. */
const headLane = 150;
const between = 260;
/** The shape the whole board aims for, to fill a wide screen. */
const aim = 1.55;

type Item = GraphItem;
type Spot = { x: number; y: number };
type Box = Spot & { width: number; height: number };

const byTitle = (a: Item, b: Item) => a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1);

function neighbours(links: Graph["links"]) {
  const near = new Map<string, string[]>();
  for (const [a, b] of links) {
    near.set(a, [...(near.get(a) ?? []), b]);
    near.set(b, [...(near.get(b) ?? []), a]);
  }
  return near;
}

/** A primitive's kind, or the last place for one with none. */
const kindRank = (item: Item) => (item.kind ? primitiveKinds.indexOf(item.kind) : primitiveKinds.length);

type Group = { source: Item; primitives: Item[] };

/**
 * The order of the sources' blocks: the tall ones first so each row is one
 * height, and within a height each block follows the one its primitives are
 * most linked to.
 */
function inOrder(groups: Group[], near: Map<string, string[]>): Group[] {
  const groupOf = new Map<string, Group>();
  for (const group of groups) for (const primitive of group.primitives) groupOf.set(primitive.id, group);
  const ties = new Map<Group, Map<Group, number>>();
  const tie = (a: Group, b: Group) => {
    const row = ties.get(a) ?? new Map<Group, number>();
    row.set(b, (row.get(b) ?? 0) + 1);
    ties.set(a, row);
  };
  for (const group of groups) {
    for (const primitive of group.primitives) {
      for (const id of near.get(primitive.id) ?? []) {
        // Straight to a primitive of another source, or through an essay that uses both.
        const others = groupOf.get(id) ? [groupOf.get(id)!] : (near.get(id) ?? []).flatMap((far) => groupOf.get(far) ?? []);
        for (const other of others) if (other !== group) tie(group, other);
      }
    }
  }
  const rows = (group: Group) => Math.ceil(group.primitives.length / across);
  const first = (a: Group, b: Group) => rows(b) - rows(a) || b.primitives.length - a.primitives.length || byTitle(a.source, b.source);
  const left = [...groups].sort(first);
  const order: Group[] = [];
  while (left.length) {
    const last = order.at(-1);
    const strength = (group: Group) => (last && rows(last) === rows(group) ? (ties.get(last)?.get(group) ?? 0) : 0);
    const next = left.reduce((best, group) => (rows(group) === rows(left[0]) && strength(group) > strength(best) ? group : best), left[0]);
    order.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return order;
}

/** Everything but the essays, for one number of blocks across. */
function below(sources: Group[], empty: Item[], loose: Item[], columns: number) {
  const places: Place[] = [];
  const card = sizes.source;
  let y = 0;
  let width = 0;

  if (sources.length) {
    y += headLane;
    for (let from = 0; from < sources.length; from += columns) {
      const row = sources.slice(from, from + columns);
      y += lane;
      row.forEach(({ source, primitives }, column) => {
        const x = column * (card.width + gutter);
        places.push({ id: source.id, x, y });
        primitives.forEach((primitive, at) =>
          places.push({
            id: primitive.id,
            x: x + (at % across) * pitch,
            y: y + card.height + gap + Math.floor(at / across) * pitch,
          }),
        );
      });
      y += card.height + Math.max(...row.map(({ primitives }) => Math.ceil(primitives.length / across))) * pitch;
    }
    width = Math.min(columns, sources.length) * (card.width + gutter) - gutter;
  }

  if (empty.length) {
    y += (sources.length ? between : 0) + headLane;
    empty.forEach((source, at) =>
      places.push({
        id: source.id,
        x: (at % columns) * (card.width + gutter),
        y: y + Math.floor(at / columns) * (card.height + gap),
      }),
    );
    y += Math.ceil(empty.length / columns) * (card.height + gap) - gap;
    width = Math.max(width, Math.min(columns, empty.length) * (card.width + gutter) - gutter);
  }

  if (!loose.length) return { places, width, height: y };

  // Beside them, as tall as they are: each kind in a block of its own.
  const kinds = [...new Set(loose.map(kindRank))].sort((a, b) => a - b).map((rank) => loose.filter((item) => kindRank(item) === rank));
  const tall = (wide: number) => headLane + kinds.reduce((sum, kind) => sum + lane + Math.ceil(kind.length / wide) * pitch, 0) - gap;
  const fair = Math.sqrt((width * y + loose.length * pitch * pitch) / aim);
  let wide = 4;
  while (tall(wide) > Math.max(y, fair)) wide += 1;
  const left = width ? width + between : 0;
  let top = headLane;
  for (const kind of kinds) {
    top += lane;
    kind.forEach((primitive, at) =>
      places.push({
        id: primitive.id,
        x: left + (at % wide) * pitch,
        y: top + Math.floor(at / wide) * pitch,
      }),
    );
    top += Math.ceil(kind.length / wide) * pitch;
  }
  return {
    places,
    width: left + Math.min(wide, loose.length) * pitch - gap,
    height: Math.max(y, top - gap),
  };
}

/** Lays the whole board out. The same graph always gives the same board. */
export function layOut({ items, links }: Pick<Graph, "items" | "links">): Place[] {
  const near = neighbours(links);
  const weight = (item: Item) => near.get(item.id)?.length ?? 0;
  const byLinks = (a: Item, b: Item) => weight(b) - weight(a) || byTitle(a, b);

  const sourceIds = new Set(items.filter((item) => item.shape === "source").map((item) => item.id));
  const taken = new Map<string, Item[]>();
  const loose: Item[] = [];
  for (const item of items) {
    if (item.shape !== "primitive") continue;
    if (item.sourceId && sourceIds.has(item.sourceId)) taken.set(item.sourceId, [...(taken.get(item.sourceId) ?? []), item]);
    else loose.push(item);
  }
  const groups: Group[] = [];
  const empty: Item[] = [];
  for (const source of items) {
    if (source.shape !== "source") continue;
    const primitives = taken.get(source.id);
    if (primitives)
      groups.push({
        source,
        primitives: primitives.sort((a, b) => kindRank(a) - kindRank(b) || byLinks(a, b)),
      });
    else empty.push(source);
  }
  const sources = inOrder(groups, near);
  empty.sort(byTitle);
  loose.sort(byLinks);
  const essays = items.filter((item) => item.shape === "essay");

  const card = sizes.essay;
  const band = (width: number) => {
    const most = Math.max(1, Math.floor((width + gutter) / (card.width + gutter)));
    const rows = Math.ceil(essays.length / most);
    return {
      rows,
      height: essays.length ? headLane + rows * (lane + card.height) + between : 0,
    };
  };
  // The number of blocks across that brings the board nearest its shape.
  let best = below(sources, empty, loose, 1);
  for (let columns = 2; columns <= 12; columns += 1) {
    const next = below(sources, empty, loose, columns);
    const off = (one: typeof best) => Math.abs(Math.log(Math.max(one.width, card.width) / (one.height + band(one.width).height) / aim));
    if (off(next) < off(best)) best = next;
  }

  const width = Math.max(best.width, card.width);
  const { rows, height } = band(width);
  const places = best.places.map((place) => ({
    ...place,
    y: place.y + height,
  }));
  if (essays.length) {
    // Each essay over the primitives it draws on, as near as a row allows.
    const at = new Map(places.map((place) => [place.id, place]));
    const centre = (essay: Item) => {
      const used = (near.get(essay.id) ?? []).flatMap((id) => at.get(id) ?? []);
      return used.length ? used.reduce((sum, place) => sum + place.x, 0) / used.length : 0;
    };
    const perRow = Math.ceil(essays.length / rows);
    const step = perRow > 1 ? Math.max(card.width + gutter, Math.floor((width - card.width) / (perRow - 1))) : 0;
    [...essays]
      .sort((a, b) => centre(a) - centre(b) || byTitle(a, b))
      .forEach((essay, index) =>
        places.push({
          id: essay.id,
          x: Math.floor(index / rows) * step,
          y: headLane + lane + (index % rows) * (lane + card.height),
        }),
      );
  }
  return places;
}

const boxOf = (item: Item, { x, y }: Spot): Box => ({
  x,
  y,
  ...sizes[item.shape],
});
const meet = (a: Box, b: Box) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

/**
 * Places for items new since the board was laid out. Nothing already placed
 * moves: a new item takes the first free space after its own kind, a primitive
 * under its source, reading across and then down.
 */
export function placeNew({ items, places }: Pick<Graph, "items"> & { places: Place[] }): Place[] {
  const at = new Map(places.map((place) => [place.id, place]));
  const boxes = items.flatMap((item) => (at.has(item.id) ? [boxOf(item, at.get(item.id)!)] : []));
  const placed = items.filter((item) => at.has(item.id));
  const foot = Math.max(0, ...boxes.map((box) => box.y + box.height));
  const corner = (like: (item: Item) => boolean): Spot | null => {
    const own = placed.filter(like).map((item) => at.get(item.id)!);
    return own.length
      ? {
          x: Math.min(...own.map((place) => place.x)),
          y: Math.min(...own.map((place) => place.y)),
        }
      : null;
  };
  const taken = new Set(items.flatMap((item) => (item.shape === "primitive" && item.sourceId ? [item.sourceId] : [])));

  const added: Place[] = [];
  for (const item of items.filter((one) => !at.has(one.id)).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const size = sizes[item.shape];
    const source = item.shape === "primitive" && item.sourceId ? at.get(item.sourceId) : undefined;
    const start =
      item.shape === "essay"
        ? corner((one) => one.shape === "essay")
        : item.shape === "source"
          ? (corner((one) => one.shape === "source" && !taken.has(one.id)) ?? corner((one) => one.shape === "source"))
          : source
            ? { x: source.x, y: source.y + sizes.source.height + gap }
            : (corner((one) => one.shape === "primitive" && !one.sourceId && one.kind === item.kind) ?? corner((one) => one.shape === "primitive" && !one.sourceId));
    const from = start ?? { x: 0, y: foot + (boxes.length ? between : 0) };
    const wide = item.shape === "primitive" ? (source ? across : 12) : 4;
    const [stepX, stepY] = item.shape === "primitive" ? [pitch, pitch] : [size.width + gutter, size.height + (item.shape === "essay" ? lane : gap)];
    for (let cell = 0; ; cell += 1) {
      const box = {
        x: from.x + (cell % wide) * stepX,
        y: from.y + Math.floor(cell / wide) * stepY,
        ...size,
      };
      if (boxes.some((other) => meet(box, other))) continue;
      boxes.push(box);
      added.push({ id: item.id, x: box.x, y: box.y });
      break;
    }
  }
  return added;
}

/** Places for whatever has none: the whole board when more is new than placed, as after a vault comes in. */
export function settle(graph: Graph, places: Place[]): Place[] {
  const placed = new Set(places.map((place) => place.id));
  const unplaced = graph.items.filter((item) => !placed.has(item.id)).length;
  if (!unplaced) return [];
  return unplaced > places.length ? layOut(graph) : placeNew({ items: graph.items, places });
}

export type Heading = {
  key: string;
  text: string;
  count: number;
  x: number;
  y: number;
  sub: boolean;
  kind?: PrimitiveKind | null;
};

/**
 * The plain names over the parts of the board, each read off where its items
 * sit: what the things are and how many, never a word about what they say.
 */
export function headingsOf(items: PlacedItem[]): Heading[] {
  const over = (key: string, text: string, own: PlacedItem[], room: number, more: Partial<Heading> = {}): Heading[] =>
    own.length
      ? [
          {
            key,
            text,
            count: own.length,
            x: Math.min(...own.map((item) => item.x)),
            y: Math.min(...own.map((item) => item.y)) - room,
            sub: false,
            ...more,
          },
        ]
      : [];
  const sources = items.filter((item) => item.shape === "source");
  const loose = items.filter((item) => item.shape === "primitive" && !item.sourceId);
  return [
    ...over(
      "essays",
      "Atomic essays",
      items.filter((item) => item.shape === "essay"),
      lane + 18,
    ),
    ...over(
      "sources",
      "Sources",
      sources.filter((item) => item.primitives.length),
      lane + 18,
    ),
    ...over(
      "empty",
      "Empty sources",
      sources.filter((item) => !item.primitives.length),
      30,
    ),
    ...over("loose", "No source", loose, lane + 18),
    ...[...primitiveKinds, null].flatMap((kind) =>
      over(
        `kind ${kind}`,
        kind ? kindPlurals[kind] : "No kind",
        loose.filter((item) => item.kind === kind),
        22,
        { sub: true, kind },
      ),
    ),
  ];
}
