// Stepping stones: a note in the middle, the notes linked to it on a near ring,
// and their links one step further on a far ring. Positions are percentages of
// a square box, so the same layout fits a side column or a phone.

// Six labelled stones is as many as a phone-wide square holds without the
// titles shrinking past reading.
export const nearMax = 6;
export const farMax = 12;

export type StoneNote = { id: string; title: string };

/** A link from a note on the near ring to a note one step further. */
export type FarLink = { from: string; to: StoneNote };

export type Point = { x: number; y: number };

export type Stones = {
  centre: StoneNote;
  near: (StoneNote & Point)[];
  /** How wide a near stone's label may be, as a percentage of the box. */
  labelWidth: number;
  far: (StoneNote & Point & { from: string[] })[];
  /** Linked notes left off the near ring. */
  moreNear: number;
  /** Notes one step further left off the far ring. */
  moreFar: number;
};

// Near stones carry a label, so their ring and label width are set by how many
// there are. The numbers were found by checking every count against every
// position on the far ring, in boxes from 288 to 400 pixels wide, with a one-line
// label in the middle at most 36% wide, for overlap.
const farRadius = 45;

function nearRing(count: number) {
  if (count <= 2) return { slots: count, radius: 16, labelWidth: 64, turn: 0 };
  // Four on the diagonals keeps the labels off the far ring at the sides.
  if (count === 4) return { slots: 4, radius: 22, labelWidth: 30, turn: Math.PI / 4 };
  // Five sit on six places, as six would.
  return { slots: count === 3 ? 3 : 6, radius: 21, labelWidth: 34, turn: 0 };
}

function onRing(radius: number, angle: number): Point {
  const round = (n: number) => Math.round(n * 100) / 100;
  return { x: round(50 + radius * Math.cos(angle)), y: round(50 + radius * Math.sin(angle)) };
}

const step = (count: number) => (2 * Math.PI) / count;
const top = -Math.PI / 2;

/**
 * Places at most `nearMax` linked notes and `farMax` notes one step further.
 * `linked` comes in the order to keep. A note on the far ring is never the
 * centre or a near note, and is drawn once however many near notes it touches.
 */
export function layoutStones(centre: StoneNote, linked: StoneNote[], farLinks: FarLink[]): Stones {
  const shown = linked.slice(0, nearMax);
  const nearIds = new Set(linked.map((note) => note.id));
  const shownIds = new Set(shown.map((note) => note.id));

  const ring = nearRing(shown.length);
  const nearAngle = (i: number) => top + ring.turn + i * step(ring.slots);
  const near = shown.map((note, i) => ({ ...note, ...onRing(ring.radius, nearAngle(i)) }));

  // Every note one step further, in the order of the near note that reaches it first.
  const order = new Map(linked.map((note, i) => [note.id, i]));
  const reached = new Map<string, { note: StoneNote; from: string[]; first: number }>();
  for (const link of farLinks) {
    if (link.to.id === centre.id || nearIds.has(link.to.id) || !order.has(link.from)) continue;
    const at = order.get(link.from)!;
    const entry = reached.get(link.to.id);
    if (!entry) reached.set(link.to.id, { note: link.to, from: [link.from], first: at });
    else {
      if (!entry.from.includes(link.from)) entry.from.push(link.from);
      entry.first = Math.min(entry.first, at);
    }
  }
  const all = [...reached.values()].sort((a, b) => a.first - b.first || a.note.title.localeCompare(b.note.title));
  // Only notes reached from a stone on the page can be drawn with a line to it.
  const drawable = all.filter((entry) => entry.from.some((id) => shownIds.has(id))).slice(0, farMax);

  // The far ring is spaced evenly, so it stays legible however the notes
  // cluster. It turns so the first group sits beside its near stone.
  const farStep = drawable.length ? step(drawable.length) : 0;
  // Linked notes on the page come first in `linked`, so `first` is also a
  // position on the near ring.
  let turn = 0;
  if (drawable.length) {
    const first = drawable[0].first;
    const group = drawable.filter((entry) => entry.first === first).length;
    turn = nearAngle(first) - top - ((group - 1) * farStep) / 2;
  }
  const far = drawable.map((entry, i) => ({
    ...entry.note,
    ...onRing(farRadius, top + turn + i * farStep),
    from: entry.from.filter((id) => shownIds.has(id)),
  }));

  return {
    centre,
    near,
    labelWidth: ring.labelWidth,
    far,
    moreNear: linked.length - shown.length,
    moreFar: all.length - far.length,
  };
}
