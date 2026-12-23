import { primitiveKinds } from "@/lib/notes/kinds";

import { type Graph, type GraphItem, type Layer, layerOf, type Place, radiusOf } from "./graph";

// Where everything sits (decision 0041). What is linked is spread out by
// forces: a line pulls its two ends together, every node pushes every other
// away, and nothing overlaps. What is linked to nothing would drift round the
// rim as dust, so it is laid in a tidy field to the right instead, one block
// for each sort of thing. It is worked out once, from a fixed seed, and kept.

/** The least room between two nodes. */
const room = 18;
/** A line's length, from the edge of one node to the edge of the other. */
const reach = 56;
/** The room a node is given beside a line that is not its own. */
const clear = 9;
const seed = 0x484f4e45;

/** Between what is linked and the field of what is not, and between two of the field's blocks. */
const fieldGap = 260;
const blockGap = 100;
/** From one node of the field to the next. */
export const pitch: Record<GraphItem["shape"], number> = {
  primitive: 46,
  source: 70,
  essay: 92,
};
/** The field's blocks from the top: the kinds of primitive, then sources, then atomic essays. */
const fieldOrder: Layer[] = [...primitiveKinds, "plain", "source", "essay"];

type Item = GraphItem;
type Body = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  near: number[];
};

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const byTitle = (a: Item, b: Item) => a.title.localeCompare(b.title) || byId(a, b);

/** The same numbers every time, from one seed. */
function chance(from: number) {
  let state = from;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function degrees(items: Item[], links: Graph["links"]) {
  const on = new Set(items.map((item) => item.id));
  const near = new Map<string, string[]>();
  for (const [a, b] of links) {
    if (!on.has(a) || !on.has(b)) continue;
    near.set(a, [...(near.get(a) ?? []), b]);
    near.set(b, [...(near.get(b) ?? []), a]);
  }
  return near;
}

/** Moves any two nodes that are too close straight apart. Says whether any were. */
function part(bodies: Body[], random: () => number): boolean {
  let moved = false;
  for (let i = 0; i < bodies.length; i += 1) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j += 1) {
      const b = bodies[j];
      const need = a.r + b.r + room;
      let dx = b.x - a.x;
      if (dx >= need || dx <= -need) continue;
      let dy = b.y - a.y;
      if (dy >= need || dy <= -need) continue;
      let apart = Math.hypot(dx, dy);
      if (apart >= need) continue;
      if (apart < 0.01) {
        const turn = random() * Math.PI * 2;
        [dx, dy, apart] = [Math.cos(turn), Math.sin(turn), 1];
      }
      const by = (need - apart) / apart / 2;
      a.x -= dx * by;
      a.y -= dy * by;
      b.x += dx * by;
      b.y += dy * by;
      moved = true;
    }
  }
  return moved;
}

/** Each group of linked nodes starts as a loose tree round its most linked node, the groups spiralling out from the biggest. */
function begin(bodies: Body[], random: () => number) {
  const seen = new Uint8Array(bodies.length);
  const first = bodies.map((_, at) => at).sort((a, b) => bodies[b].near.length - bodies[a].near.length || byId(bodies[a], bodies[b]));
  const groups: { at: number; from: number }[][] = [];
  for (const root of first) {
    if (seen[root]) continue;
    seen[root] = 1;
    const group = [{ at: root, from: -1 }];
    for (let next = 0; next < group.length; next += 1) {
      for (const other of bodies[group[next].at].near) {
        if (seen[other]) continue;
        seen[other] = 1;
        group.push({ at: other, from: group[next].at });
      }
    }
    groups.push(group);
  }
  groups.sort((a, b) => b.length - a.length);
  let covered = 0;
  groups.forEach((group, count) => {
    const wide = 60 * Math.sqrt(group.length);
    const far = count ? Math.sqrt(covered / Math.PI) + wide : 0;
    const turn = count * 2.399963;
    covered += Math.PI * wide * wide;
    for (const { at, from } of group) {
      const body = bodies[at];
      if (from < 0) {
        [body.x, body.y] = [far * Math.cos(turn), far * Math.sin(turn)];
        continue;
      }
      const parent = bodies[from];
      const [way, step] = [random() * Math.PI * 2, parent.r + body.r + reach];
      [body.x, body.y] = [parent.x + step * Math.cos(way), parent.y + step * Math.sin(way)];
    }
  });
}

/** Spreads the linked nodes out. `pairs` are the lines, by number. */
function spread(bodies: Body[], pairs: [number, number][]) {
  const random = chance(seed);
  begin(bodies, random);
  const [push, pull, far] = [400, 0.028, 560 ** 2];
  for (let tick = 0, heat = 1; tick < 340; tick += 1, heat *= 0.986) {
    for (const [i, j] of pairs) {
      const [a, b] = [bodies[i], bodies[j]];
      const [dx, dy] = [b.x + b.vx - a.x - a.vx || 0.01, b.y + b.vy - a.y - a.vy || 0.01];
      const long = Math.hypot(dx, dy);
      const by = ((long - (a.r + b.r + reach)) / long) * heat * (1 / Math.min(a.near.length, b.near.length)) * 0.9;
      // The end with fewer lines gives way more.
      const share = a.near.length / (a.near.length + b.near.length);
      b.vx -= dx * by * share;
      b.vy -= dy * by * share;
      a.vx += dx * by * (1 - share);
      a.vy += dy * by * (1 - share);
    }
    for (let i = 0; i < bodies.length; i += 1) {
      const a = bodies[i];
      for (let j = i + 1; j < bodies.length; j += 1) {
        const b = bodies[j];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const apart = dx * dx + dy * dy;
        if (apart > far) continue;
        const by = (push * heat) / Math.max(apart, 100);
        a.vx -= dx * by;
        a.vy -= dy * by;
        b.vx += dx * by;
        b.vy += dy * by;
      }
    }
    for (const body of bodies) {
      body.vx = (body.vx - body.x * pull * heat) * 0.6;
      body.vy = (body.vy - body.y * pull * heat) * 0.6;
      body.x += body.vx;
      body.y += body.vy;
    }
    part(bodies, random);
  }
  // A node sitting on a line that is not its own steps off it, and the line gives a little.
  for (let pass = 0; pass < 36; pass += 1) {
    let moved = false;
    for (const [i, j] of pairs) {
      const [a, b] = [bodies[i], bodies[j]];
      const [ex, ey] = [b.x - a.x, b.y - a.y];
      const long = ex * ex + ey * ey;
      if (long < 1) continue;
      const [left, right, top, bottom] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
      for (let k = 0; k < bodies.length; k += 1) {
        if (k === i || k === j) continue;
        const c = bodies[k];
        const need = c.r + clear;
        if (c.x < left - need || c.x > right + need || c.y < top - need || c.y > bottom + need) continue;
        const along = ((c.x - a.x) * ex + (c.y - a.y) * ey) / long;
        if (along < 0.03 || along > 0.97) continue;
        let [dx, dy] = [c.x - (a.x + along * ex), c.y - (a.y + along * ey)];
        let off = Math.hypot(dx, dy);
        if (off >= need) continue;
        if (off < 0.01) [dx, dy, off] = [-ey / Math.sqrt(long), ex / Math.sqrt(long), 1];
        const by = (need - off) / off;
        c.x += dx * by * 0.7;
        c.y += dy * by * 0.7;
        for (const end of [a, b]) {
          end.x -= dx * by * 0.15;
          end.y -= dy * by * 0.15;
        }
        moved = true;
      }
    }
    const parted = part(bodies, random);
    if (!moved && !parted) break;
  }
  for (let pass = 0; pass < 300 && part(bodies, random); pass += 1);
}

/** The field's blocks, each a grid `across` wide, one under the other. */
function field(loose: Item[], left: number, top: number, wide: number): { places: Place[]; height: number } {
  const places: Place[] = [];
  let y = top;
  for (const layer of fieldOrder) {
    const block = loose.filter((item) => layerOf(item) === layer).sort(byTitle);
    if (!block.length) continue;
    const step = pitch[block[0].shape];
    const across = Math.max(1, Math.floor(wide / step));
    block.forEach((item, at) =>
      places.push({
        id: item.id,
        x: left + step / 2 + (at % across) * step,
        y: y + step / 2 + Math.floor(at / across) * step,
      }),
    );
    y += Math.ceil(block.length / across) * step + blockGap;
  }
  return { places, height: Math.max(0, y - blockGap - top) };
}

/** Lays the whole graph out. The same graph always gives the same places. */
export function layOut({ items, links }: Pick<Graph, "items" | "links">): Place[] {
  const near = degrees(items, links);
  const sorted = [...items].sort(byId);
  const linked = sorted.filter((item) => near.has(item.id));
  const loose = sorted.filter((item) => !near.has(item.id));

  const at = new Map(linked.map((item, index) => [item.id, index]));
  const bodies = linked.map((item): Body => {
    const mine = near.get(item.id)!;
    return {
      id: item.id,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: radiusOf(item.shape, mine.length),
      near: mine.map((id) => at.get(id)!),
    };
  });
  const pairs = links.flatMap(([a, b]): [number, number][] => (at.has(a) && at.has(b) ? [[at.get(a)!, at.get(b)!]] : []));
  if (bodies.length) spread(bodies, pairs);

  const places: Place[] = bodies.map(({ id, x, y }) => ({
    id,
    x: Math.round(x),
    y: Math.round(y),
  }));
  const right = Math.max(0, ...bodies.map((body) => body.x + body.r));
  const top = Math.min(0, ...bodies.map((body) => body.y - body.r));
  const tall = Math.max(700, ...bodies.map((body) => body.y + body.r)) - top;
  // As narrow as keeps the field no taller than what is linked.
  let best = field(loose, 0, 0, 414);
  for (let wide = 460; best.height > tall && wide <= 1840; wide += 46) best = field(loose, 0, 0, wide);
  const left = Math.round(right + (bodies.length ? fieldGap : 0));
  for (const place of best.places)
    places.push({
      id: place.id,
      x: place.x + left,
      y: Math.round(place.y + top),
    });
  return places;
}

/**
 * Places for items new since the graph was laid out. Nothing already placed
 * moves. A new item with links goes by what it is linked to, in the nearest
 * free space; one with none takes the next free space in its block of the field.
 */
export function placeNew({ items, links, places }: Pick<Graph, "items" | "links"> & { places: Place[] }): Place[] {
  const near = degrees(items, links);
  const radius = (item: Item) => radiusOf(item.shape, near.get(item.id)?.length ?? 0);
  const spot = new Map(places.map((place) => [place.id, place]));
  const placed = items.flatMap((item) =>
    spot.has(item.id)
      ? [
          {
            item,
            x: spot.get(item.id)!.x,
            y: spot.get(item.id)!.y,
            r: radius(item),
          },
        ]
      : [],
  );
  const isFree = (x: number, y: number, r: number) => placed.every((other) => Math.hypot(other.x - x, other.y - y) >= r + other.r + room);
  const stillLoose = () => placed.filter((one) => !near.has(one.item.id));

  const added: Place[] = [];
  const put = (item: Item, x: number, y: number) => {
    const place = { id: item.id, x: Math.round(x), y: Math.round(y) };
    spot.set(item.id, place);
    placed.push({ item, ...place, r: radius(item) });
    added.push(place);
  };

  for (const item of items.filter((one) => !spot.has(one.id)).sort(byId)) {
    const r = radius(item);
    const anchors = (near.get(item.id) ?? []).flatMap((id) => placed.find((one) => one.item.id === id) ?? []);
    if (near.has(item.id)) {
      const among = anchors.length ? anchors : placed.filter((one) => near.has(one.item.id));
      const cx = among.reduce((sum, one) => sum + one.x, 0) / (among.length || 1);
      const cy = among.reduce((sum, one) => sum + one.y, 0) / (among.length || 1);
      // Rings out from the middle of what it is linked to; beside it, when that is one thing.
      for (let ring = anchors.length === 1 ? anchors[0].r + r + reach : 0; ; ring += 14) {
        const steps = ring ? Math.max(8, Math.floor((Math.PI * 2 * ring) / 28)) : 1;
        let found = false;
        for (let step = 0; step < steps && !found; step += 1) {
          const turn = (step / steps) * Math.PI * 2 + ring * 0.37;
          const [x, y] = [cx + ring * Math.cos(turn), cy + ring * Math.sin(turn)];
          if (!isFree(x, y, r)) continue;
          put(item, x, y);
          found = true;
        }
        if (found) break;
      }
      continue;
    }
    const all = stillLoose();
    const own = all.filter((one) => layerOf(one.item) === layerOf(item));
    const step = pitch[item.shape];
    // Its block's corner and width, read off where the field already is.
    const from = own.length
      ? {
          x: Math.min(...own.map((one) => one.x)),
          y: Math.min(...own.map((one) => one.y)),
        }
      : all.length
        ? {
            x: Math.min(...all.map((one) => one.x - pitch[one.item.shape] / 2)) + step / 2,
            y: Math.max(...all.map((one) => one.y + pitch[one.item.shape] / 2)) + blockGap + step / 2,
          }
        : {
            x: Math.max(0, ...placed.map((one) => one.x + one.r)) + (placed.length ? fieldGap : 0) + step / 2,
            y: Math.min(0, ...placed.map((one) => one.y - one.r)) + step / 2,
          };
    const edge = Math.max(from.x + step / 2, ...all.map((one) => one.x + pitch[one.item.shape] / 2));
    const across = Math.max(1, Math.floor((edge - from.x + step / 2) / step));
    for (let cell = 0; ; cell += 1) {
      const [x, y] = [from.x + (cell % across) * step, from.y + Math.floor(cell / across) * step];
      if (!isFree(x, y, r - room / 2)) continue;
      put(item, x, y);
      break;
    }
  }
  return added;
}

/** Places for whatever has none: the whole graph when more is new than placed, as after a vault comes in. */
export function settle(graph: Graph, places: Place[]): Place[] {
  const placed = new Set(places.map((place) => place.id));
  const unplaced = graph.items.filter((item) => !placed.has(item.id)).length;
  if (!unplaced) return [];
  return unplaced > places.length ? layOut(graph) : placeNew({ items: graph.items, links: graph.links, places });
}
