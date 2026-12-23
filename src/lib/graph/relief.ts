import type { PlacedItem } from "./graph";
import { contour, type Grid, type Land, type Loop } from "./land";

// The lie of the land. It rises where the writer has worked: an item lifts the
// ground round it by how much it is tied to, so a hill is where notes, sources
// and atomic essays have been joined up, and a plain is what still lies loose.

// How far one item's rise spreads; wider than tall, as the map is.
const spread = { x: 135, y: 100 };

const gauss = (dx: number, dy: number) => Math.exp(-0.5 * (dx * dx + dy * dy));

/** Height over the grid, 0 to 1. Every region keeps its own hills: the ground falls to a border by `dip`, and each item lifts it by `least` even if it is tied to nothing. */
export function heights({ grid, regions }: Land<PlacedItem>, dip: number, least: number): Float32Array {
  const { across, down, cell, left, top, owner, hold } = grid;
  const field = new Float32Array(across * down);
  for (const item of regions.flatMap((region) => region.items)) {
    const lift = least + Math.min(6, item.near.length) + (item.shape === "essay" ? 1.5 : 0);
    const [cx, cy] = [(item.x - left) / cell, (item.y - top) / cell];
    const [rx, ry] = [(3 * spread.x) / cell, (3 * spread.y) / cell];
    for (let row = Math.max(0, Math.floor(cy - ry)); row < Math.min(down, cy + ry); row++) {
      for (let column = Math.max(0, Math.floor(cx - rx)); column < Math.min(across, cx + rx); column++) {
        field[row * across + column] += lift * gauss(((column - cx) * cell) / spread.x, ((row - cy) * cell) / spread.y);
      }
    }
  }
  for (let at = 0; at < field.length; at++) {
    field[at] *= owner[at] < 0 ? 1 - dip : 1 - dip + dip * Math.min(1, Math.max(0, hold[at] - 0.06) * 1.8);
  }
  // Near the top of what there is, not the one highest point, so a single peak does not flatten the rest.
  const reached = [...field].filter((value) => value > 0.05).sort((a, b) => a - b);
  const most = reached[Math.floor(reached.length * 0.985)] || 1;
  return blur(field.map((value) => Math.min(1.15, value / most)), grid, 1);
}

/** Three passes of a box, close to a bell curve. */
function blur(field: Float32Array, { across, down }: Grid, radius: number): Float32Array {
  let from = field;
  for (let pass = 0; pass < 3; pass++) {
    for (const [stride, lines, length, next] of [
      [1, down, across, across],
      [across, across, down, 1],
    ]) {
      const to = new Float32Array(from.length);
      for (let line = 0; line < lines; line++) {
        let sum = 0;
        const value = (at: number) => (at < 0 || at >= length ? 0 : from[line * next + at * stride]);
        for (let at = -radius; at <= radius; at++) sum += value(at);
        for (let at = 0; at < length; at++) {
          to[line * next + at * stride] = sum / (2 * radius + 1);
          sum += value(at + radius + 1) - value(at - radius);
        }
      }
      from = to;
    }
  }
  return from;
}

/** The ground of each region drawn in from its borders with its corners rounded off. */
export function plots(land: Land<PlacedItem>, radius: number, level: number): Loop[][] {
  const { grid } = land;
  return land.regions.map((_, index) => {
    const own = new Float32Array(grid.owner.length);
    for (let at = 0; at < own.length; at++) own[at] = grid.owner[at] === index ? 1 : 0;
    return contour(grid, blur(own, grid, radius), level);
  });
}

/** Light from the north-west over the hills: how much each cell is lit (above 0) or in shade (below). */
export function hillshade(field: Float32Array, { across, down }: Grid, steep: number): Float32Array {
  const lit = new Float32Array(field.length);
  for (let row = 1; row < down - 1; row++) {
    for (let column = 1; column < across - 1; column++) {
      const at = row * across + column;
      const [dx, dy] = [field[at + 1] - field[at - 1], field[at + across] - field[at - across]];
      lit[at] = Math.max(-1, Math.min(1, (dx + dy * 1.3) * steep));
    }
  }
  return lit;
}
