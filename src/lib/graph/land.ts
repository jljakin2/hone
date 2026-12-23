import { byRegion, extentOf, nameRoom, nameSpot, noSharedTag, type Point, referenceZoom } from "./regions";

// The ground under the items: each region's land is wherever its own items are
// the densest. Worked out from every item on the map whatever is filtered, so
// a filter never moves a border.

export type Loop = Point[];

export type LandRegion<T> = {
  id: string | null;
  name: string;
  items: T[];
  /** Where its name goes. */
  spot: Point;
  outline: Loop[];
};

export type Land<T> = {
  regions: LandRegion<T>[];
  /** The edge of all the land together. */
  coast: Loop[];
  extent: ReturnType<typeof extentOf>;
  /** The zoom the names' clearings were made for. */
  zoom: number;
  /** The region at a point, or -1 off the land. */
  regionAt: (x: number, y: number) => number;
  /** Which of the map's tints each region has, never the same as a neighbour's. 0 is for no shared tag. */
  tints: number[];
  grid: Grid;
};

/** The ground as a grid of cells: whose each one is, and how firmly (0 at a border, 1 deep inside). */
export type Grid = { across: number; down: number; cell: number; left: number; top: number; owner: Int16Array; hold: Float32Array };

export const tintCount = 5;

// How far an item's hold on the ground reaches; wider than tall, as the map is.
const reach = { x: 150, y: 98 };
const threshold = 0.34;
const margin = { x: 460, y: 320 };

export function surveyLand<T extends Point & { regionId: string | null }>(items: T[], nameOf: (id: string) => string | undefined): Land<T> {
  const extent = extentOf(items);
  const zoom = referenceZoom(extent.width, extent.height);
  // A map of a few hundred items spans a few thousand units: about 200 cells across.
  const cell = Math.max(24, extent.width / 260);
  const [left, top] = [extent.left - margin.x, extent.top - margin.y];
  const across = Math.ceil((extent.width + 2 * margin.x) / cell);
  const down = Math.ceil((extent.height + 2 * margin.y) / cell);

  const groups = byRegion(items).map(({ regionId, items: own }) => {
    const name = regionId ? (nameOf(regionId) ?? "") : noSharedTag;
    const room = nameRoom(name, own.length, zoom);
    return { id: regionId, name, items: own, room, spot: nameSpot(own, items, room) };
  });

  const total = new Float32Array(across * down);
  const holds = groups.map(({ items: own, spot, room }) => {
    const field = new Float32Array(across * down);
    const add = (at: Point) => {
      const [cx, cy] = [(at.x - left) / cell, (at.y - top) / cell];
      const [rx, ry] = [(3 * reach.x) / cell, (3 * reach.y) / cell];
      for (let row = Math.max(0, Math.floor(cy - ry)); row < Math.min(down, cy + ry); row++) {
        for (let column = Math.max(0, Math.floor(cx - rx)); column < Math.min(across, cx + rx); column++) {
          const [dx, dy] = [((column - cx) * cell) / reach.x, ((row - cy) * cell) / reach.y];
          const by = Math.exp(-0.5 * (dx * dx + dy * dy));
          field[row * across + column] += by;
          total[row * across + column] += by;
        }
      }
    };
    own.forEach(add);
    // The clearing for the name is the region's own ground too.
    const steps = Math.max(1, Math.round(room.width / reach.x));
    for (let step = 0; step <= steps; step++) add({ x: spot.x + (step / steps - 0.5) * room.width * 0.8, y: spot.y });
    return field;
  });

  const point = ({ x, y }: Point) => ({ x: left + x * cell, y: top + y * cell });
  // A thin patch with land all round it is land too, not a pond.
  const sea = new Uint8Array(across * down);
  const shore = [0];
  sea[0] = 1;
  for (let at = shore.pop(); at !== undefined; at = shore.pop()) {
    const column = at % across;
    for (const next of [column > 0 ? at - 1 : -1, column < across - 1 ? at + 1 : -1, at - across, at + across]) {
      if (next < 0 || next >= sea.length || sea[next] || total[next] >= threshold) continue;
      sea[next] = 1;
      shore.push(next);
    }
  }
  for (let at = 0; at < total.length; at++) if (!sea[at]) total[at] = Math.max(total[at], threshold * 1.05);

  const strongest = (at: number) => {
    let best = 0;
    for (let index = 1; index < holds.length; index++) if (holds[index][at] > holds[best][at]) best = index;
    return best;
  };
  const owner = new Int16Array(across * down);
  for (let at = 0; at < owner.length; at++) owner[at] = total[at] < threshold ? -1 : strongest(at);

  // Where an edge crosses between two grid points, as a share of the way. Both
  // regions beside it work it out alike, so their edges are one line.
  const crossing = (from: number, to: number) => {
    const [mine, theirs] = [owner[from], owner[to]];
    const lead = (at: number) => (mine < 0 || theirs < 0 ? total[at] - threshold : holds[mine][at] - holds[theirs][at]);
    const [a, b] = [lead(from), lead(to)];
    return a === b ? 0.5 : a / (a - b);
  };
  // And where three grounds meet, every edge goes through the one point.
  const isCorner = (at: number) => new Set([owner[at], owner[at + 1], owner[at + across], owner[at + across + 1]]).size > 2;
  const outline = (inside: (at: number) => boolean) => loops({ inside, across, down, crossing, isCorner }).map((loop) => loop.map(point));

  const regions = groups.map((group, index) => ({
    id: group.id,
    name: group.name,
    items: group.items,
    spot: group.spot,
    outline: outline((at) => owner[at] === index),
  }));
  const coast = outline((at) => owner[at] >= 0);

  const hold = new Float32Array(across * down);
  for (let at = 0; at < hold.length; at++) {
    if (owner[at] < 0) continue;
    const mine = holds[owner[at]][at];
    let next = 0;
    for (let index = 0; index < holds.length; index++) if (index !== owner[at]) next = Math.max(next, holds[index][at]);
    hold[at] = mine > 0 ? (mine - next) / (mine + next) : 0;
  }

  return {
    regions,
    coast,
    extent,
    zoom,
    tints: tintsOf(groups.map(({ id }) => id), owner, across),
    grid: { across, down, cell, left, top, owner, hold },
    regionAt: (x, y) => {
      const [column, row] = [Math.round((x - left) / cell), Math.round((y - top) / cell)];
      return column < 0 || row < 0 || column >= across || row >= down ? -1 : owner[row * across + column];
    },
  };
}

/** The biggest region first, each takes the tint used least so far that no neighbour has. */
function tintsOf(ids: (string | null)[], owner: Int16Array, across: number): number[] {
  const beside = ids.map(() => new Set<number>());
  for (let at = 0; at + across < owner.length; at++) {
    for (const next of [at + 1, at + across]) {
      const [a, b] = [owner[at], owner[next]];
      if (a < 0 || b < 0 || a === b) continue;
      beside[a].add(b);
      beside[b].add(a);
    }
  }
  const tints: number[] = [];
  const used = new Array<number>(tintCount + 1).fill(0);
  ids.forEach((id, index) => {
    if (id === null) return void (tints[index] = 0);
    const near = new Set([...beside[index]].map((other) => tints[other]));
    const all = Array.from({ length: tintCount }, (_, at) => at + 1);
    const open = all.filter((tint) => !near.has(tint));
    const tint = (open.length ? open : all).sort((a, b) => used[a] - used[b] || a - b)[0];
    used[tint] += 1;
    tints[index] = tint;
  });
  return tints;
}

/** The edges of everywhere on a grid that reaches a level, as smooth-running loops in map units. */
export function contour({ across, down, cell, left, top }: Omit<Grid, "owner" | "hold">, field: Float32Array, level: number): Loop[] {
  const crossing = (from: number, to: number) => (field[from] === field[to] ? 0.5 : (level - field[from]) / (field[to] - field[from]));
  return loops({ inside: (at) => field[at] >= level, across, down, crossing, isCorner: () => false }).map((loop) =>
    // Every third point is enough for the curve through them, and keeps it from showing the grid.
    (loop.length > 24 ? loop.filter((_, at) => at % 3 === 0) : loop).map(({ x, y }) => ({ x: left + x * cell, y: top + y * cell })),
  );
}

type Ground = {
  inside: (at: number) => boolean;
  across: number;
  down: number;
  crossing: (from: number, to: number) => number;
  isCorner: (at: number) => boolean;
};

/** The outer edges of a ground on the grid, as closed loops (marching squares). Holes and specks are left out. */
function loops({ inside, across, down, crossing, isCorner }: Ground): Loop[] {
  // Each crossing of a grid line has one key, so the pieces of an edge join up.
  const crossings = new Map<number, Point>();
  const next = new Map<number, number>();
  // The corner an edge turns at on its way from a crossing to the next.
  const corners = new Map<number, Point>();
  const cross = (x: number, y: number, vertical: boolean): number => {
    const at = y * across + x;
    const key = at * 2 + (vertical ? 1 : 0);
    if (!crossings.has(key)) {
      const share = crossing(at, vertical ? at + across : at + 1);
      crossings.set(key, vertical ? { x, y: y + share } : { x: x + share, y });
    }
    return key;
  };
  for (let y = 0; y < down - 1; y++) {
    for (let x = 0; x < across - 1; x++) {
      const at = y * across + x;
      const [nw, ne] = [inside(at), inside(at + 1)];
      const [sw, se] = [inside(at + across), inside(at + across + 1)];
      if (nw === ne && nw === sw && nw === se) continue;
      const join = (from: number, to: number) => {
        next.set(from, to);
        if (isCorner(at)) corners.set(from, { x: x + 0.5, y: y + 0.5 });
      };
      const north = () => cross(x, y, false);
      const south = () => cross(x, y + 1, false);
      const west = () => cross(x, y, true);
      const east = () => cross(x + 1, y, true);
      // Always with the ground on the right, going clockwise round it.
      if (nw && !sw && !ne && !se) join(north(), west());
      else if (ne && !nw && !sw && !se) join(east(), north());
      else if (se && !nw && !sw && !ne) join(south(), east());
      else if (sw && !nw && !ne && !se) join(west(), south());
      else if (nw && ne && !sw && !se) join(east(), west());
      else if (sw && se && !nw && !ne) join(west(), east());
      else if (nw && sw && !ne && !se) join(north(), south());
      else if (ne && se && !nw && !sw) join(south(), north());
      else if (!nw && ne && sw && se) join(west(), north());
      else if (!ne && nw && sw && se) join(north(), east());
      else if (!se && nw && ne && sw) join(east(), south());
      else if (!sw && nw && ne && se) join(south(), west());
      else if (nw && se) {
        join(north(), west());
        join(south(), east());
      } else {
        join(east(), north());
        join(west(), south());
      }
    }
  }
  const found: Loop[] = [];
  const seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: Loop = [];
    let at: number | undefined = start;
    while (at !== undefined && !seen.has(at)) {
      seen.add(at);
      loop.push(crossings.get(at)!);
      const corner = corners.get(at);
      // Twice over, so the curve drawn through the loop goes right to it.
      if (corner) loop.push(corner, corner);
      at = next.get(at);
    }
    // Clockwise loops are ground, the other way round they are holes in it.
    let area = 0;
    for (let index = 0; index < loop.length; index++) {
      const [a, b] = [loop[index], loop[(index + 1) % loop.length]];
      area += (a.x * b.y - b.x * a.y) / 2;
    }
    if (Math.abs(area) > 12) found.push(area > 0 ? loop : []);
  }
  return found.filter((loop) => loop.length);
}
