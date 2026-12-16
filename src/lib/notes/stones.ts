// Stepping stones: a note, the notes linked to it, and their links one step
// further, each under the near note that reaches it first. Every stone sits on
// a line of its own, so its whole title fits however many there are.

// Six near and twelve far stones keep the map to a glance; the rest are counted.
export const nearMax = 6;
export const farMax = 12;

export type StoneNote = { id: string; title: string };

/** A link from a note on the near ring to a note one step further. */
export type FarLink = { from: string; to: StoneNote };

export type Stones = {
  centre: StoneNote;
  near: StoneNote[];
  /** Each with every near stone on the map that reaches it, the first one it hangs under. */
  far: (StoneNote & { from: string[] })[];
  /** Linked notes left off the map. */
  moreNear: number;
  /** Notes one step further left off the map. */
  moreFar: number;
};

/**
 * Takes at most `nearMax` linked notes and `farMax` notes one step further.
 * `linked` comes in the order to keep. A note one step further is never the
 * centre or a near note, and is shown once however many near notes it touches,
 * in the order of the near note that reaches it first.
 */
export function layoutStones(centre: StoneNote, linked: StoneNote[], farLinks: FarLink[]): Stones {
  const near = linked.slice(0, nearMax);
  const nearIds = new Set(linked.map((note) => note.id));
  const shownIds = new Set(near.map((note) => note.id));

  const order = new Map(linked.map((note, i) => [note.id, i]));
  const reached = new Map<string, { note: StoneNote; from: string[] }>();
  for (const link of farLinks) {
    if (link.to.id === centre.id || nearIds.has(link.to.id) || !order.has(link.from)) continue;
    const entry = reached.get(link.to.id);
    if (!entry) reached.set(link.to.id, { note: link.to, from: [link.from] });
    else if (!entry.from.includes(link.from)) entry.from.push(link.from);
  }
  const first = (from: string[]) => Math.min(...from.map((id) => order.get(id)!));
  const all = [...reached.values()]
    .map((entry) => ({ ...entry, from: [...entry.from].sort((a, b) => order.get(a)! - order.get(b)!) }))
    .sort((a, b) => first(a.from) - first(b.from) || a.note.title.localeCompare(b.note.title));
  // Only notes reached from a stone on the map can hang under one.
  const far = all
    .filter((entry) => entry.from.some((id) => shownIds.has(id)))
    .slice(0, farMax)
    .map((entry) => ({ ...entry.note, from: entry.from.filter((id) => shownIds.has(id)) }));

  return { centre, near, far, moreNear: linked.length - near.length, moreFar: all.length - far.length };
}
