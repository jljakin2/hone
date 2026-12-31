import { byWeight, type PlacedItem } from "./graph";
import { type Shared, sharedFrom, stepsFrom } from "./steps";

// How everything is arranged round the item in the middle (decision 0067):
// what it came from is under it, what was made from it is over it, and what is
// only linked to it is beside it. Only two things have a direction: a primitive
// came from the source it names, and an essay was made from the primitives and
// sources tied to it. Every other link has none that is known.

function cameFrom(item: PlacedItem): PlacedItem[] {
  if (item.shape === "essay") return item.near.filter((one) => one.shape !== "essay");
  return item.shape === "primitive" ? item.sources.filter((one) => one.id === item.sourceId) : [];
}

export function madeFrom(item: PlacedItem): PlacedItem[] {
  if (item.shape === "primitive") return item.essays;
  return item.shape === "source" ? item.near.filter((one) => one.shape === "essay" || (one.shape === "primitive" && one.sourceId === item.id)) : [];
}

/** An item a step further on, with those of the first step it hangs from. */
export type Hung = { item: PlacedItem; from: PlacedItem[] };
/** What is on one side of the middle, up or down. */
export type Chain = { first: PlacedItem[]; second: Hung[] };

function chain(item: PlacedItem, onward: (item: PlacedItem) => PlacedItem[]): Chain {
  const first = onward(item);
  const hung = new Map<PlacedItem, PlacedItem[]>();
  for (const one of first) {
    for (const next of onward(one)) if (next !== item && !item.near.includes(next)) hung.set(next, [...(hung.get(next) ?? []), one]);
  }
  const holds = new Set([...hung.values()].flat());
  return {
    // Those that lead further come first, so what hangs from them has its card to hang from.
    first: [...first.filter((one) => holds.has(one)), ...first.filter((one) => !holds.has(one))],
    second: [...hung].map(([next, from]) => ({ item: next, from })).sort((a, b) => b.from.length - a.from.length || byWeight(a.item, b.item)),
  };
}

export type Around = {
  above: Chain;
  below: Chain;
  beside: PlacedItem[];
  /** For an essay, the primitives not in it that two or more of its links lead to. */
  close: Shared[];
};

/** Everything round an item, of a graph of `size` items. */
export function around(item: PlacedItem, size: number): Around {
  const [above, below] = [chain(item, madeFrom), chain(item, cameFrom)];
  const directed = new Set([...above.first, ...below.first]);
  return {
    above,
    below,
    beside: item.near.filter((one) => !directed.has(one)),
    close: item.shape === "essay" ? sharedFrom(item, stepsFrom(item, size, 2, () => true).steps).filter((one) => one.item.shape === "primitive") : [],
  };
}
