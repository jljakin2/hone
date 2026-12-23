import type { Graph, GraphItem, GraphTag, Place, Shape } from "./graph";
import { byRegion, extentOf, nameRoom, nameSpot, noSharedTag, type Point, referenceZoom } from "./regions";

// Works out where everything on the map sits. The same items, links and tags
// always give the same map: nothing here is random, and every order is fixed.
// Most of a vault links to nothing, so shared tags decide where an item goes
// and links only nudge it.

type Item = Pick<GraphItem, "id" | "shape" | "tagIds">;

// Titles are wide, so the map is laid out in a squashed space and stretched.
const stretch = 1.75;
const mostRegions = 14;
// Half the room an item keeps to itself, in the squashed space.
const radii: Record<Shape, number> = { primitive: 42, source: 47, essay: 60 };

// How far the map may zoom out to make room for names, as a share of the zoom without them.
const spread = 0.6;

// The clearing for a region's name is an oval, a little bigger than the name.
const clearing = 1.12;
// How close a new item may sit to one already there, as a share of the room each was given.
const squeeze = 0.68;

/** A number from 0 to 1 that depends only on the text. */
function hash(text: string): number {
  let value = 2166136261;
  for (let at = 0; at < text.length; at++) value = Math.imul(value ^ text.charCodeAt(at), 16777619);
  value ^= value >>> 15;
  value = Math.imul(value, 2246822507);
  return ((value ^ (value >>> 13)) >>> 0) / 4294967296;
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function tally<K>(counts: Map<K, number>, key: K, by = 1) {
  counts.set(key, (counts.get(key) ?? 0) + by);
}

/** The key with the highest count; the order of `rank` breaks a tie. */
function most<K>(counts: Map<K, number>, rank: (key: K) => number): K | undefined {
  let best: K | undefined;
  for (const [key, count] of counts) {
    if (best === undefined || count > counts.get(best)! || (count === counts.get(best)! && rank(key) < rank(best))) best = key;
  }
  return best;
}

function neighbours(links: Graph["links"]) {
  const near = new Map<string, string[]>();
  for (const [a, b] of links) {
    near.set(a, [...(near.get(a) ?? []), b]);
    near.set(b, [...(near.get(b) ?? []), a]);
  }
  return near;
}

/**
 * The writer's tags that name a region: the ones that between them take in the
 * most items. `open` are the items to find one for, and `room` how many more
 * the map can hold.
 */
function chooseRegions(items: Item[], order: string[], open = items, room = mostRegions): string[] {
  const least = Math.min(8, Math.max(2, Math.round(items.length / 70)));
  const tagged = items.filter((item) => item.tagIds.length);
  const total = new Map<string, number>();
  for (const item of tagged) for (const tag of item.tagIds) tally(total, tag);
  // A tag on more than half of everything would be a map with one place on it.
  const usable = order.filter((tag) => total.has(tag) && (tagged.length < 40 || total.get(tag)! <= tagged.length / 2));

  const chosen: string[] = [];
  let left = open.filter((item) => item.tagIds.length);
  while (chosen.length < room) {
    const gain = new Map<string, number>();
    for (const item of left) for (const tag of item.tagIds) tally(gain, tag);
    let best: string | undefined;
    for (const tag of usable) {
      if (!chosen.includes(tag) && (gain.get(tag) ?? 0) > (best ? gain.get(best)! : 0)) best = tag;
    }
    if (!best || gain.get(best)! < least) break;
    chosen.push(best);
    left = left.filter((item) => !item.tagIds.includes(best));
  }
  return chosen;
}

/** The tags in use, the most used first, then by name. */
function orderOf(items: Item[], tags: GraphTag[]): string[] {
  const names = new Map(tags.map((tag) => [tag.id, tag.name]));
  const uses = new Map<string, number>();
  for (const item of items) for (const tag of item.tagIds) tally(uses, tag);
  return [...uses.keys()].sort(
    (a, b) => uses.get(b)! - uses.get(a)! || (names.get(a) ?? "").localeCompare(names.get(b) ?? "") || (a < b ? -1 : 1),
  );
}

/**
 * Items placed one at a time are placed before their tag has enough of them to
 * be a region. Once it has, the ground they are on takes the tag's name. Only
 * items in no region are looked at, and none moves.
 */
export function nameRegions({ items, tags }: Pick<Graph, "items" | "tags">, places: Place[]): Place[] {
  const known = new Map(items.map((item) => [item.id, item]));
  const open = places.flatMap(({ id, regionId }) => (regionId === null && known.get(id)?.tagIds.length ? [known.get(id)!] : []));
  if (!open.length) return places;
  const named = new Set(places.flatMap(({ regionId }) => regionId ?? []));
  const order = orderOf(items, tags);
  const without = open.filter((item) => !item.tagIds.some((tag) => named.has(tag)));
  const added = chooseRegions(items, order, without, mostRegions - named.size);
  // The narrowest tag that names a region says the most about the item, as in `assign`.
  const regions = order.filter((tag) => named.has(tag) || added.includes(tag)).reverse();
  return places.map((place) =>
    place.regionId === null ? { ...place, regionId: regions.find((tag) => known.get(place.id)?.tagIds.includes(tag)) ?? null } : place,
  );
}

/** Which region each item is in. */
function assign(items: Item[], links: Graph["links"], order: string[]): Map<string, string | null> {
  const chosen = chooseRegions(items, order);
  const rank = new Map(order.map((tag, at) => [tag, at]));
  const total = new Map<string, number>();
  for (const item of items) for (const tag of item.tagIds) tally(total, tag);

  const region = new Map<string, string | null>();
  // Under two region tags, the narrower one says more about the item.
  for (const item of items) {
    const own = item.tagIds.filter((tag) => chosen.includes(tag));
    own.sort((a, b) => total.get(a)! - total.get(b)! || rank.get(a)! - rank.get(b)!);
    region.set(item.id, own[0] ?? null);
  }
  // Under none, its tags go where the items that share them went.
  const company = new Map<string, Map<string, number>>();
  for (const item of items) {
    const home = region.get(item.id);
    if (!home) continue;
    for (const tag of item.tagIds) {
      if (!company.has(tag)) company.set(tag, new Map());
      tally(company.get(tag)!, home);
    }
  }
  const byRank = (tag: string) => rank.get(tag) ?? 0;
  for (const item of items) {
    if (region.get(item.id)) continue;
    const pull = new Map<string, number>();
    for (const tag of item.tagIds) for (const [home, count] of company.get(tag) ?? []) tally(pull, home, count / total.get(tag)!);
    region.set(item.id, most(pull, byRank) ?? null);
  }
  // With no tag to go by, as an essay written in Hone has none, it goes where its links are.
  const near = neighbours(links);
  for (let round = 0; round < 3; round++) {
    const found = new Map<string, string>();
    for (const item of items) {
      if (region.get(item.id)) continue;
      const pull = new Map<string, number>();
      for (const id of near.get(item.id) ?? []) if (region.get(id)) tally(pull, region.get(id)!);
      const home = most(pull, byRank);
      if (home) found.set(item.id, home);
    }
    if (!found.size) break;
    for (const [id, home] of found) region.set(id, home);
  }
  return region;
}

type Body = Point & { r: number };

/** Pushes apart every two bodies that are closer than their radii allow. */
function separate(bodies: Body[], strength: number, room = 1) {
  const size = 2 * room * bodies.reduce((biggest, body) => Math.max(biggest, body.r), 1);
  const cells = new Map<string, number[]>();
  const cellOf = (value: number) => Math.floor(value / size);
  bodies.forEach((body, at) => {
    const key = `${cellOf(body.x)},${cellOf(body.y)}`;
    const cell = cells.get(key);
    if (cell) cell.push(at);
    else cells.set(key, [at]);
  });
  bodies.forEach((body, at) => {
    const [column, row] = [cellOf(body.x), cellOf(body.y)];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const other of cells.get(`${column + dx},${row + dy}`) ?? []) {
          if (other <= at) continue;
          const to = bodies[other];
          let [x, y] = [to.x - body.x, to.y - body.y];
          const gap = (body.r + to.r) * room;
          if (x === 0 && y === 0) [x, y] = [0.01 * (1 + (at % 7)), 0.01 * (1 + (other % 5))];
          const away = Math.hypot(x, y);
          if (away >= gap) continue;
          const push = ((gap - away) / away / 2) * strength;
          body.x -= x * push;
          body.y -= y * push;
          to.x += x * push;
          to.y += y * push;
        }
      }
    }
  });
}

type Region = Body & { id: string | null; name: string; items: Item[]; room: { x: number; y: number } };

/** Sets the regions beside each other, the ones that share most closest. */
function placeRegions(regions: Region[], items: Item[], links: Graph["links"], home: Map<string, string | null>) {
  const index = new Map(regions.map((region, at) => [region.id, at]));
  const shared = new Map<string, number>();
  const pair = (a: number, b: number, by: number) => {
    if (a !== b) tally(shared, a < b ? `${a},${b}` : `${b},${a}`, by);
  };
  for (const item of items) {
    const own = index.get(home.get(item.id) ?? null)!;
    for (const tag of item.tagIds) if (index.has(tag)) pair(own, index.get(tag)!, 1);
  }
  for (const [a, b] of links) {
    if (home.has(a) && home.has(b)) pair(index.get(home.get(a)!)!, index.get(home.get(b)!)!, 2);
  }
  const strongest = Math.max(1, ...shared.values());
  const pulls = [...shared].map(([key, count]) => ({ pair: key.split(",").map(Number), by: count / strongest }));

  // Out from the middle in a spiral, the biggest first, and settled from there.
  regions.forEach((region, at) => {
    region.x = Math.cos(at * 2.4) * Math.sqrt(at) * 330;
    region.y = Math.sin(at * 2.4) * Math.sqrt(at) * 330;
  });
  const rounds = 300;
  for (let round = 0; round < rounds; round++) {
    const heat = 1 - round / rounds;
    for (const { pair: [a, b], by } of pulls) {
      const [one, other] = [regions[a], regions[b]];
      const [x, y] = [other.x - one.x, other.y - one.y];
      const away = Math.hypot(x, y) || 1;
      const over = Math.max(0, away - one.r - other.r);
      const move = ((over * by * 0.06) / away) * heat;
      one.x += x * move;
      one.y += y * move;
      other.x -= x * move;
      other.y -= y * move;
    }
    for (const region of regions) {
      region.x *= 1 - 0.05 * heat;
      region.y *= 1 - 0.035 * heat;
    }
    for (let pass = 0; pass < 4; pass++) separate(regions, 0.8);
  }
}

/** Keeps a body inside its region and out of the clearing for the region's name. */
function keepIn(body: Body, region: Region) {
  let [x, y] = [body.x - region.x, body.y - region.y];
  const [wide, tall] = [region.room.x * clearing + body.r * 0.5, region.room.y * clearing + body.r * 0.5];
  const inside = Math.hypot(x / wide, y / tall);
  if (inside < 1) {
    const out = 1 / Math.max(inside, 0.05);
    x *= out;
    y *= out;
  }
  const away = Math.hypot(x, y);
  const most = region.r - body.r * 0.7;
  if (away > most) [x, y] = [(x / away) * most, (y / away) * most];
  body.x = region.x + x;
  body.y = region.y + y;
}

/** Lays out the whole map. */
export function layOut({ items: given, links, tags }: { items: Item[]; links: Graph["links"]; tags: GraphTag[] }): Place[] {
  const items = [...given].sort(byId);
  if (!items.length) return [];
  const names = new Map(tags.map((tag) => [tag.id, tag.name]));
  const order = orderOf(items, tags);
  const home = assign(items, links, order);

  // A name is drawn at a fixed size, so how much of the map it needs depends on
  // how big the map is, which depends on the names: a few rounds settle it.
  // Long names never would, so the map only spreads so far for them.
  const groups = byRegion(items.map((item) => ({ item, regionId: home.get(item.id)! })));
  let zoom = 1;
  let least = 0;
  let regions: Region[] = [];
  for (let round = 0; round < 8; round++) {
    regions = groups.map(({ regionId, items: own }) => {
      const name = regionId ? (names.get(regionId) ?? "") : noSharedTag;
      const room = nameRoom(name, own.length, zoom);
      const half = { x: room.width / 2 / stretch, y: room.height / 2 };
      const area = own.reduce((sum, { item }) => sum + (2 * radii[item.shape]) ** 2, 0) + Math.PI * half.x * half.y * clearing ** 2;
      const r = Math.max(Math.sqrt(area / Math.PI) * 1.04 + 12, half.x * clearing + 70);
      return { id: regionId, name, items: own.map(({ item }) => item), room: half, r, x: 0, y: 0 };
    });
    placeRegions(regions, items, links, home);
    const edges = regions.flatMap(({ x, y, r }) => [
      { x: (x - r) * stretch, y: y - r },
      { x: (x + r) * stretch, y: y + r },
    ]);
    const extent = extentOf(edges);
    zoom = Math.max(least, Math.min(zoom, referenceZoom(extent.width, extent.height) * 1.02));
    if (!round) least = zoom * spread;
  }

  // Inside a region, items gather by the other tag they share most.
  const bodies = new Map<string, Body & { region: Region; anchor: Point }>();
  for (const region of regions) {
    const within = new Map<string, number>();
    for (const item of region.items) for (const tag of item.tagIds) if (tag !== region.id) tally(within, tag);
    const groupOf = (item: Item) =>
      most(new Map(item.tagIds.filter((tag) => (within.get(tag) ?? 0) > 1).map((tag) => [tag, within.get(tag)!])), (tag) => order.indexOf(tag)) ?? "";
    const members = new Map<string, number>();
    for (const item of region.items) tally(members, groupOf(item));
    const sorted = [...members.keys()].sort((a, b) => members.get(b)! - members.get(a)! || order.indexOf(a) - order.indexOf(b));
    const turn = hash(region.id ?? "") * Math.PI * 2;
    const anchors = new Map(
      sorted.map((tag, at) => {
        const angle = turn + (at / sorted.length) * Math.PI * 2;
        return [tag, { x: region.x + Math.cos(angle) * region.r * 0.62, y: region.y + Math.sin(angle) * region.r * 0.62 }];
      }),
    );
    for (const item of region.items) {
      const anchor = anchors.get(groupOf(item))!;
      const angle = hash(item.id) * Math.PI * 2;
      const away = hash(`${item.id}:`) * region.r * 0.3;
      bodies.set(item.id, {
        x: anchor.x + Math.cos(angle) * away,
        y: anchor.y + Math.sin(angle) * away,
        r: radii[item.shape],
        region,
        anchor,
      });
    }
  }
  const all = [...bodies.values()];
  const springs = links.flatMap(([a, b]) => {
    const [one, other] = [bodies.get(a), bodies.get(b)];
    return one && other && one.region === other.region ? [{ one, other }] : [];
  });
  const rounds = 320;
  for (let round = 0; round < rounds; round++) {
    const heat = Math.max(0, 1 - round / (rounds * 0.75));
    for (const body of all) {
      body.x += (body.anchor.x - body.x) * 0.06 * heat;
      body.y += (body.anchor.y - body.y) * 0.06 * heat;
    }
    for (const { one, other } of springs) {
      const [x, y] = [other.x - one.x, other.y - one.y];
      const away = Math.hypot(x, y) || 1;
      const move = (Math.max(0, away - 95) / away) * 0.08 * heat;
      one.x += x * move;
      one.y += y * move;
      other.x -= x * move;
      other.y -= y * move;
    }
    // Given extra room at first, items spread over their region instead of heaping up.
    if (heat) separate(all, 0.6, 1.3);
    else for (let pass = 0; pass < 3; pass++) separate(all, 0.9);
    for (const body of all) keepIn(body, body.region);
  }

  const extent = extentOf(all);
  const middle = { x: extent.left + extent.width / 2, y: extent.top + extent.height / 2 };
  return items.map((item) => {
    const body = bodies.get(item.id)!;
    return {
      id: item.id,
      regionId: home.get(item.id)!,
      x: Math.round((body.x - middle.x) * stretch * 10) / 10,
      y: Math.round((body.y - middle.y) * 10) / 10,
    };
  });
}

/**
 * Finds a place for each item that has none, near the items it shares tags
 * with, then the ones it is linked to, in the nearest free space. Nothing
 * already placed moves.
 */
export function placeNew({
  items,
  links,
  tags,
  places,
}: {
  items: Item[];
  links: Graph["links"];
  tags: GraphTag[];
  places: Place[];
}): Place[] {
  const known = new Map(items.map((item) => [item.id, item]));
  const names = new Map(tags.map((tag) => [tag.id, tag.name]));
  const near = neighbours(links);
  const taken = [...places];
  const placed = new Map(taken.map((place) => [place.id, place]));
  const added: Place[] = [];

  const extent = extentOf(taken);
  const zoom = referenceZoom(extent.width, extent.height);
  const regions = new Map(
    byRegion(taken).map(({ regionId, items: own }) => {
      const room = nameRoom(regionId ? (names.get(regionId) ?? "") : noSharedTag, own.length, zoom);
      return [regionId, { size: own.length, room, spot: nameSpot(own, taken, room) }];
    }),
  );

  for (const item of items.filter(({ id }) => !placed.has(id)).sort(byId)) {
    // How much each placed item has to do with this one.
    const ties = new Map<Place, number>();
    if (item.tagIds.length) {
      for (const place of taken) {
        const shared = known.get(place.id)?.tagIds.filter((tag) => item.tagIds.includes(tag)).length ?? 0;
        if (shared) ties.set(place, shared * shared);
      }
    }
    if (!ties.size) {
      for (const id of near.get(item.id) ?? []) if (placed.has(id)) ties.set(placed.get(id)!, 1);
    }

    const own = item.tagIds.filter((tag) => regions.has(tag)).sort((a, b) => regions.get(a)!.size - regions.get(b)!.size || (a < b ? -1 : 1));
    let regionId: string | null = own[0] ?? null;
    if (!regionId) {
      const pull = new Map<string | null, number>();
      for (const [place, weight] of ties) tally(pull, place.regionId, weight);
      regionId = most(pull, (id) => [...regions.keys()].indexOf(id)) ?? null;
    }

    const inRegion = [...ties].filter(([place]) => place.regionId === regionId);
    const strongest = Math.max(0, ...inRegion.map(([, weight]) => weight));
    const company = strongest ? inRegion.filter(([, weight]) => weight === strongest).map(([place]) => place) : taken.filter((place) => place.regionId === regionId);
    // The middle of a spread-out group can be far from all of it, so it starts beside the one nearest that middle.
    const middle = company.length
      ? { x: company.reduce((sum, { x }) => sum + x, 0) / company.length, y: company.reduce((sum, { y }) => sum + y, 0) / company.length }
      : { x: 0, y: extent.bottom + 400 };
    const start = company.reduce<Point>(
      (best, place) => (Math.hypot(place.x - middle.x, place.y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y) ? place : best),
      company[0] ?? middle,
    );

    const r = radii[item.shape];
    const free = (spot: Point, strict: boolean) => {
      let closest: Place | undefined;
      let gap = Infinity;
      for (const place of taken) {
        const away = Math.hypot((place.x - spot.x) / stretch, place.y - spot.y);
        const need = (r + radii[known.get(place.id)?.shape ?? "primitive"]) * squeeze;
        if (away < need) return false;
        if (away < gap) [gap, closest] = [away, place];
      }
      for (const { room, spot: name } of regions.values()) {
        if (Math.abs(name.x - spot.x) < room.width / 2 + 30 && Math.abs(name.y - spot.y) < room.height / 2 + 30) return false;
      }
      // Not in the middle of another region while there is room in its own.
      return !strict || !closest || closest.regionId === regionId;
    };
    let spot: Point | undefined;
    for (const strict of [true, false]) {
      for (let step = 0; step < 4000 && !spot; step++) {
        const away = 14 * Math.sqrt(step);
        const at = { x: start.x + Math.cos(step * 2.399963) * away * stretch, y: start.y + Math.sin(step * 2.399963) * away };
        if (free(at, strict)) spot = at;
      }
    }
    const place: Place = {
      id: item.id,
      regionId,
      x: Math.round((spot ?? start).x * 10) / 10,
      y: Math.round((spot ?? start).y * 10) / 10,
    };
    taken.push(place);
    placed.set(place.id, place);
    added.push(place);
  }
  return added;
}

/**
 * The places still to save. Once more items are new than placed, as after a
 * vault is brought in, the whole map is laid out afresh; otherwise only the
 * new items get a place.
 */
export function settle(graph: Graph, places: Place[]): Place[] {
  const placed = new Set(places.map((place) => place.id));
  const unplaced = graph.items.filter((item) => !placed.has(item.id)).length;
  if (!unplaced) return [];
  return unplaced > places.length ? layOut(graph) : placeNew({ ...graph, places: nameRegions(graph, places) });
}
