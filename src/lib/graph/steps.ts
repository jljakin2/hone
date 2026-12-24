import { byWeight, type PlacedItem } from "./graph";

// What a picked item shows: everything within so many steps of links of it.
// Two steps is where an item meets what its neighbours share, which is where
// a connection not yet made can be seen. These are counts of the writer's own
// links and nothing more: the graph never says what one means, and adds none.

export const depths = [1, 2, 3] as const;
export type Depth = (typeof depths)[number];

/** Everything within `depth` steps of links of an item, the nearest first, and how many steps each is from it by item number: 0 for the item itself, -1 for what is further off or switched off. */
export function stepsFrom(item: PlacedItem, size: number, depth: number, isOn: (item: PlacedItem) => boolean): { steps: Int8Array; reached: PlacedItem[] } {
  const steps = new Int8Array(size).fill(-1);
  steps[item.index] = 0;
  const reached = [item];
  let edge = [item];
  for (let step = 1; step <= depth; step += 1) {
    const next: PlacedItem[] = [];
    for (const from of edge) {
      for (const other of from.near) {
        if (steps[other.index] >= 0 || !isOn(other)) continue;
        steps[other.index] = step;
        next.push(other);
        reached.push(other);
      }
    }
    edge = next;
  }
  return { steps, reached };
}

export type Shared = { item: PlacedItem; through: number };

/** The items two steps from one that are reached through two or more of what it is linked to, the most shared first. */
export function sharedFrom(item: PlacedItem, steps: Int8Array): Shared[] {
  const through = new Map<PlacedItem, number>();
  for (const near of item.near) {
    if (steps[near.index] !== 1) continue;
    for (const other of near.near) if (steps[other.index] === 2) through.set(other, (through.get(other) ?? 0) + 1);
  }
  return [...through]
    .filter(([, count]) => count >= 2)
    .map(([other, count]) => ({ item: other, through: count }))
    .sort((a, b) => b.through - a.through || byWeight(a.item, b.item));
}
