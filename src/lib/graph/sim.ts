// The graph is alive, as Obsidian's is: a line is a spring between its two
// ends, every node pushes every other away, and all of them are drawn gently
// to the middle. It runs a step a frame while it is warm, cools, and stops.
// The forces and their numbers are d3-force's, written out here for 700 nodes
// on typed arrays: every pair is weighed directly, which takes a millisecond
// or two a step, so no dependency and no tree are needed.
//
// What Obsidian's lacks is a memory. Here every node has a home, the place it
// last came to rest. While a node is dragged, only what is within two links of
// it is simulated at all: those follow on their springs, eased by a light pull
// home, and everything further off does not move by a hair. A node let go
// stays exactly where it was dropped. Only what the writer moved has moved,
// and a drag costs a few dozen nodes' forces, not the whole graph's.

import type { PlacedItem } from "./graph";

/** How warm the simulation is when it is counted as still. */
export const cool = 0.002;
/** How warm it is kept while a node is held, so its neighbours follow. */
export const held = 0.3;

const cooling = 0.0228;
const drag = 0.6;
const push = 30;
/** Past this two nodes do not push each other: a far part of the graph is not moved by a near one. */
const reach = 340;
const restLength = 30;
/** The room kept between two nodes. */
const room = 2.5;
/** What is linked is drawn to the middle; what is linked to nothing less so, and drifts at the edge of the cloud. */
const gravity = { linked: 0.062, loose: 0.044 };
const seed = 0x484f4e45;
const golden = Math.PI * (3 - Math.sqrt(5));
/** How firmly a node that follows a dragged one is drawn home, by how many links off it is: it eases toward the dragged node and does not chase it. */
const kept = [0, 0.03, 0.1];

export type Sim = {
  size: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  r: Float64Array;
  toMiddle: Float64Array;
  /** Where each node last came to rest, and how firmly it is kept there: 0 is free. */
  homeX: Float64Array;
  homeY: Float64Array;
  hold: Float64Array;
  /** The only nodes that move, when not all do: the ones following a drag, or the ones new to the graph. Null when all move. */
  loose: number[] | null;
  /** By node: 1 if it may move. */
  moves: Uint8Array;
  /** What each node is linked to, by number. */
  near: number[][];
  from: Uint32Array;
  to: Uint32Array;
  stiff: Float64Array;
  /** How much of a spring's pull its far end takes: the end with fewer links moves more. */
  share: Float64Array;
  /** How warm it is, from 1 to 0, and what it is cooling towards. */
  alpha: number;
  target: number;
  /** How strongly linked items pull together, where 1 is the usual. */
  pull: number;
  /** The node under the writer's finger, which goes where the finger does. */
  grip: number;
  gripX: number;
  gripY: number;
  /** The node last dropped, which stays where it was dropped while the rest cools. */
  dropped: number;
};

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

/** A place that is the same each time for the same number: a spiral out from the middle. */
function spiral(at: number, step: number): [number, number] {
  const far = step * Math.sqrt(at + 0.5);
  return [far * Math.cos(at * golden), far * Math.sin(at * golden)];
}

/**
 * The simulation of some items, each link once. Items come in at their kept
 * places. One with none comes in beside what it is linked to; when most have
 * none, as on a first visit, all start scattered over a small disc from a
 * fixed seed, so the graph settles the same way each time it has to.
 */
export function makeSim(items: PlacedItem[], pull: number): Sim & { fresh: boolean; added: number } {
  const size = items.length;
  const pairs: [number, number][] = [];
  for (const item of items) for (const other of item.near) if (item.index < other.index) pairs.push([item.index, other.index]);
  const sim: Sim = {
    size,
    x: new Float64Array(size),
    y: new Float64Array(size),
    vx: new Float64Array(size),
    vy: new Float64Array(size),
    r: Float64Array.from(items, (item) => item.r),
    toMiddle: Float64Array.from(items, (item) => (item.near.length ? gravity.linked : gravity.loose)),
    homeX: new Float64Array(size),
    homeY: new Float64Array(size),
    hold: new Float64Array(size),
    loose: null,
    moves: new Uint8Array(size).fill(1),
    near: items.map((item) => item.near.map((other) => other.index)),
    from: Uint32Array.from(pairs, ([a]) => a),
    to: Uint32Array.from(pairs, ([, b]) => b),
    stiff: Float64Array.from(pairs, ([a, b]) => 1 / Math.min(items[a].near.length, items[b].near.length)),
    share: Float64Array.from(pairs, ([a, b]) => items[a].near.length / (items[a].near.length + items[b].near.length)),
    alpha: 0,
    target: 0,
    pull,
    grip: -1,
    gripX: 0,
    gripY: 0,
    dropped: -1,
  };
  const added = items.filter((item) => !item.placed).length;
  const fresh = added > size / 2;
  if (fresh) {
    // In the order of their ids, so the same vault starts the same way whatever order it was read in.
    const random = chance(seed);
    const wide = 6 * Math.sqrt(size);
    for (const item of [...items].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const [far, turn] = [wide * Math.sqrt(random()), 2 * Math.PI * random()];
      [sim.x[item.index], sim.y[item.index]] = [far * Math.cos(turn), far * Math.sin(turn)];
    }
    sim.alpha = 1;
  } else {
    let far = 0;
    for (const item of items) if (item.placed) far = Math.max(far, Math.hypot(item.x, item.y));
    for (const item of items) {
      const known = item.near.filter((other) => other.placed);
      let [x, y] = [item.x, item.y];
      if (!item.placed) {
        const [dx, dy] = spiral(item.index % 89, 3);
        // Beside what it is linked to; or, linked to nothing placed, at the edge of the cloud.
        if (known.length) [x, y] = [known.reduce((sum, other) => sum + other.x, 0) / known.length + dx, known.reduce((sum, other) => sum + other.y, 0) / known.length + dy];
        else [x, y] = [(far + 20) * Math.cos(item.index * golden) + dx, (far + 20) * Math.sin(item.index * golden) + dy];
      }
      [sim.x[item.index], sim.y[item.index]] = [x, y];
    }
    // What had a place keeps it exactly; what is new finds its own beside them.
    if (added) {
      sim.alpha = 0.3;
      only(sim, items.filter((item) => !item.placed).map((item) => item.index));
    }
  }
  sim.homeX.set(sim.x);
  sim.homeY.set(sim.y);
  return Object.assign(sim, { fresh, added });
}

/** The same items with a link more or fewer: each stays where it is, and what was moving moves on. */
export function carryOn(sim: Sim, was: Sim): Sim {
  const { x, y, vx, vy, homeX, homeY, hold, moves, loose, alpha, target, grip, gripX, gripY, dropped } = was;
  return Object.assign(sim, { x, y, vx, vy, homeX, homeY, hold, moves, loose, alpha, target, grip, gripX, gripY, dropped });
}

export const isWarm = (sim: Sim) => sim.alpha >= cool || sim.target > 0 || sim.grip >= 0;

/** Lets only these nodes move. */
function only(sim: Sim, loose: number[] | null): void {
  sim.loose = loose;
  sim.moves.fill(loose ? 0 : 1);
  for (const index of loose ?? []) sim.moves[index] = 1;
}

/** Takes hold of a node: it goes where the finger goes, what is within two links of it follows, and nothing else moves. */
export function grab(sim: Sim, index: number): void {
  sim.hold.fill(0);
  let edge = [index];
  const seen = new Set(edge);
  for (let far = 1; far < kept.length; far += 1) {
    const next: number[] = [];
    for (const from of edge) {
      for (const other of sim.near[from]) {
        if (seen.has(other)) continue;
        seen.add(other);
        sim.hold[other] = kept[far];
        next.push(other);
      }
    }
    edge = next;
  }
  only(sim, [...seen]);
  [sim.grip, sim.gripX, sim.gripY, sim.target, sim.dropped] = [index, sim.x[index], sim.y[index], held, -1];
}

/** Lets go of it. It stays where it was dropped; what followed it settles round it, and it cools. */
export function release(sim: Sim): void {
  [sim.dropped, sim.grip, sim.target] = [sim.grip, -1, 0];
}

/** It has cooled: where everything is now is home, and all may move again. */
export function rest(sim: Sim): void {
  sim.alpha = 0;
  sim.homeX.set(sim.x);
  sim.homeY.set(sim.y);
  sim.hold.fill(0);
  sim.vx.fill(0);
  sim.vy.fill(0);
  sim.dropped = -1;
  only(sim, null);
}

/** Warms it all through, as when a setting that moves the whole graph is changed. */
export function stir(sim: Sim, alpha: number): void {
  sim.hold.fill(0);
  sim.dropped = -1;
  only(sim, null);
  sim.alpha = Math.max(sim.alpha, alpha);
}

/** What one node is given by another: pushed away, and harder if one is on the other. */
function part(sim: Sim, i: number, j: number, away: number): [number, number] | null {
  let dx = sim.x[j] - sim.x[i];
  if (dx > reach || dx < -reach) return null;
  let dy = sim.y[j] - sim.y[i];
  let apart = dx * dx + dy * dy;
  if (apart > reach * reach) return null;
  if (apart < 0.01) {
    // Two in the same spot part along a line that is theirs alone.
    [dx, dy] = [0.1 * Math.cos(i + j), 0.1 * Math.sin(i + j)];
    apart = 0.01;
  }
  let by = away / apart;
  const need = sim.r[i] + sim.r[j] + room;
  // Never one on another: the nearer they are inside each other's room, the harder they part.
  if (apart < need * need) by += (0.3 * (need - Math.sqrt(apart))) / Math.sqrt(apart);
  return [dx * by, dy * by];
}

/** One step: every force once, then every node moved by what it was given. */
export function tick(sim: Sim): void {
  const { size, x, y, vx, vy, r, toMiddle, homeX, homeY, hold, from, to, stiff, share, moves, loose } = sim;
  sim.alpha += (sim.target - sim.alpha) * cooling;
  const alpha = sim.alpha;

  const rest = restLength / Math.sqrt(sim.pull);
  for (let at = 0; at < from.length; at += 1) {
    const [a, b] = [from[at], to[at]];
    let dx = x[b] + vx[b] - x[a] - vx[a] || 1e-3;
    let dy = y[b] + vy[b] - y[a] - vy[a] || 1e-3;
    const long = Math.sqrt(dx * dx + dy * dy);
    const by = ((long - rest) / long) * alpha * Math.min(1, stiff[at] * sim.pull);
    dx *= by;
    dy *= by;
    if (moves[b]) {
      vx[b] -= dx * share[at];
      vy[b] -= dy * share[at];
    }
    if (moves[a]) {
      vx[a] += dx * (1 - share[at]);
      vy[a] += dy * (1 - share[at]);
    }
  }

  const [far, away] = [reach * reach, push * alpha];
  if (loose) {
    // Only a few move: each is weighed against every node, and the others are not touched.
    for (const i of loose) {
      for (let j = 0; j < size; j += 1) {
        const by = j === i ? null : part(sim, i, j, away);
        if (!by) continue;
        vx[i] -= by[0];
        vy[i] -= by[1];
      }
    }
  } else {
    // All move: the same weighing as `part`, written out, each pair once and both pushed, since this is where the time goes.
    for (let i = 0; i < size; i += 1) {
      const [xi, yi, ri] = [x[i], y[i], r[i] + room];
      let [pushX, pushY] = [0, 0];
      for (let j = i + 1; j < size; j += 1) {
        let dx = x[j] - xi;
        if (dx > reach || dx < -reach) continue;
        let dy = y[j] - yi;
        let apart = dx * dx + dy * dy;
        if (apart > far) continue;
        if (apart < 0.01) {
          [dx, dy] = [0.1 * Math.cos(i + j), 0.1 * Math.sin(i + j)];
          apart = 0.01;
        }
        let by = away / apart;
        const need = ri + r[j];
        if (apart < need * need) by += (0.3 * (need - Math.sqrt(apart))) / Math.sqrt(apart);
        dx *= by;
        dy *= by;
        pushX -= dx;
        pushY -= dy;
        vx[j] += dx;
        vy[j] += dy;
      }
      vx[i] += pushX;
      vy[i] += pushY;
    }
  }

  const move = (i: number) => {
    if (i === sim.grip) [x[i], y[i], vx[i], vy[i]] = [sim.gripX, sim.gripY, 0, 0];
    else if (i === sim.dropped) [vx[i], vy[i]] = [0, 0];
    else {
      vx[i] = (vx[i] - (x[i] * toMiddle[i] + (x[i] - homeX[i]) * hold[i]) * alpha) * drag;
      vy[i] = (vy[i] - (y[i] * toMiddle[i] + (y[i] - homeY[i]) * hold[i]) * alpha) * drag;
      x[i] += vx[i];
      y[i] += vy[i];
    }
  };
  if (loose) for (const i of loose) move(i);
  else for (let i = 0; i < size; i += 1) move(i);
}

/** Runs it until it is still, all at once: for a reader who has asked for no motion, and to learn where a graph will come to rest. */
export function settle(sim: Sim): void {
  for (let step = 0; step < 600 && sim.alpha >= cool; step += 1) tick(sim);
  rest(sim);
}
