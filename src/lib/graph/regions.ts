// Where a region's name goes. The layout leaves a clearing for it and the map
// finds the same clearing again from the stored places, so a name never covers
// the items under it.

export type Point = { x: number; y: number };

// The map is laid out to be read whole in a window this big, less its panels.
const reference = { width: 1034, height: 662 };

/** The zoom at which a map this big just fits the reference window. */
export function referenceZoom(width: number, height: number): number {
  return Math.min(1, reference.width / Math.max(width, 1), reference.height / Math.max(height, 1));
}

/** A region's name grows with what is in it, from 16 to 29 pixels. */
export function nameSize(count: number): number {
  const share = (Math.sqrt(count) - Math.sqrt(12)) / (Math.sqrt(90) - Math.sqrt(12));
  return Math.round(16 + 13 * Math.min(1, Math.max(0, share)));
}

/** The most letters of a region's name on one line; a longer one takes two. */
export const nameLine = 18;

/** The room a name and the counts under it take, in map units at the reference zoom. A little over, as it cannot be measured on the server. */
export function nameRoom(name: string, count: number, zoom: number): { width: number; height: number } {
  const size = nameSize(count);
  const letters = Math.min(name.length, nameLine);
  const lines = name.length > nameLine ? 2 : 1;
  return { width: (Math.max(letters * size * 0.6, 112) + 8) / zoom, height: (size * (1 + (lines - 1) * 1.3) + 28) / zoom };
}

/** The spot among a region's items where its name covers the fewest of all the items, and of those the nearest their middle. */
export function nameSpot(own: Point[], all: Point[], room: { width: number; height: number }): Point {
  const box = extentOf(own);
  const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const reach = { x: room.width / 2 + 12, y: room.height / 2 + 12 };
  // How far the name can go from the middle and still have the region's items round it.
  const span = { x: Math.max(0, (box.width - room.width) / 2), y: Math.max(0, (box.height - room.height) / 2) };
  const close = all.filter((item) => Math.abs(item.x - middle.x) < span.x + reach.x && Math.abs(item.y - middle.y) < span.y + reach.y);
  let best = middle;
  let least = Infinity;
  const steps = 16;
  for (let row = -steps; row <= steps; row++) {
    for (let column = -steps; column <= steps; column++) {
      const spot = { x: middle.x + (column / steps) * span.x, y: middle.y + (row / steps) * span.y };
      const away = Math.hypot(column, row) / 1000;
      if (away >= least) continue;
      let cost = away;
      for (const item of close) {
        if (Math.abs(item.x - spot.x) < reach.x && Math.abs(item.y - spot.y) < reach.y) cost += 1;
      }
      if (cost < least) {
        least = cost;
        best = spot;
      }
    }
  }
  return best;
}

export function extentOf(points: Point[]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Splits placed items by region, the biggest region first. */
export function byRegion<T extends { regionId: string | null }>(items: T[]): { regionId: string | null; items: T[] }[] {
  const regions = new Map<string | null, T[]>();
  for (const item of items) {
    const list = regions.get(item.regionId);
    if (list) list.push(item);
    else regions.set(item.regionId, [item]);
  }
  return [...regions]
    .map(([regionId, list]) => ({ regionId, items: list }))
    .sort((a, b) => b.items.length - a.items.length || String(a.regionId).localeCompare(String(b.regionId)));
}

/** What the region of items that share no tag is called. */
export const noSharedTag = "No shared tag";
