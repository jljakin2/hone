import type { Kind, SourceType } from "./kinds";
// Stepping stones: a note in the middle, the notes linked to it on its two
// sides, and their links one step further out beyond those. Each stone's title
// wraps to three lines, so a title of up to about sixty characters shows whole.

// Six near and twelve far stones keep the map to a glance; the rest are counted.
export const nearMax = 6;
export const farMax = 12;
// Of the six near places, essays that use the note keep up to two.
const essaysKept = 2;

/** `kind` and `sourceType` say which icon it is shown with, where the reader asked for them. */
export type StoneNote = { id: string; title: string; kind?: Kind; sourceType?: SourceType };

/** A link from a note on the near ring to a note one step further. */
export type FarLink = { from: string; to: StoneNote };

export type Stones = {
  centre: StoneNote;
  near: StoneNote[];
  /** Essays that gathered this note, sharing the near ring with the linked notes. */
  essays: StoneNote[];
  /** Each with every near stone on the map that reaches it, the first one it hangs under. */
  far: (StoneNote & { from: string[] })[];
  /** Linked notes left off the map. */
  moreNear: number;
  /** Notes one step further left off the map. */
  moreFar: number;
  /** Essays left off the map. */
  moreEssays: number;
};

/**
 * Takes at most `nearMax` linked notes and `farMax` notes one step further.
 * `linked` comes in the order to keep. A note one step further is never the
 * centre or a near note, and is shown once however many near notes it touches,
 * in the order of the near note that reaches it first. Essays that use the
 * note take the near places the linked notes leave, and keep up to two of
 * them however many notes are linked.
 */
export function layoutStones(
  centre: StoneNote,
  linked: StoneNote[],
  farLinks: FarLink[],
  essays: StoneNote[] = [],
): Stones {
  const near = linked.slice(0, nearMax - Math.min(essays.length, essaysKept));
  const shownEssays = essays.slice(0, nearMax - near.length);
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

  return {
    centre,
    near,
    essays: shownEssays,
    far,
    moreNear: linked.length - near.length,
    moreFar: all.length - far.length,
    moreEssays: essays.length - shownEssays.length,
  };
}

// The map's geometry, in CSS pixels. It is drawn at one width everywhere: in a
// column wide enough to hold it on a desktop, and in a canvas that pans on a
// phone. Each side is a column of near stones, with the far stones each one
// reaches hung below it, set further out.
export const mapWidth = 552;
/** How wide a title may run before it wraps: 9rem. */
export const labelWidth = 144;
const centreLabelWidth = 112;
const maxLines = 3;
const lineHeight = 16;
// The centre stone's widest, and the gap between it and each side.
const centreHalf = 68;
const gutter = 20;
// A near stone is its label, 10px of padding a side and a 1px border.
const nearWidth = labelWidth + 22;
// A far stone is its 10px dot, a 6px gap and its label, set 16px further out.
const farWidth = labelWidth + 16;
const farIndent = 16;
const pad = 16;
const nearToFar = 8;
const farGap = 6;
const groupGap = 16;
// The map is at least this tall, and few stones spread out in it, up to so far apart.
const leastHeight = 340;
const groupGapMost = 72;

// Rough widths of 12px Geist, erring wide: a title measured at 285px for 49
// characters. The map measures each stone once it is drawn; this is its first
// guess, and the only one without a browser.
function charWidth(char: string) {
  if ("MWmw@".includes(char)) return 10.5;
  if ("iljtfrI.,;:'!|()[] ".includes(char)) return 4.2;
  if (char >= "A" && char <= "Z") return 8.5;
  return 7;
}

const wordWidth = (word: string) => [...word].reduce((sum, char) => sum + charWidth(char), 0);

/** How many lines a title takes at `width`, wrapped at spaces as the browser does, up to three. */
export function labelLines(title: string, width = labelWidth) {
  let lines = 1;
  let line = 0;
  for (const word of title.split(/\s+/).filter(Boolean)) {
    const size = wordWidth(word);
    const next = line === 0 ? size : line + charWidth(" ") + size;
    if (next <= width) line = next;
    else {
      // A word wider than the label breaks wherever it must.
      lines += line === 0 ? 0 : 1;
      lines += Math.max(0, Math.ceil(size / width) - 1);
      line = size % width || width;
    }
    if (lines >= maxLines) return maxLines;
  }
  return lines;
}

export type Box = { x: number; y: number; width: number; height: number };
export type Side = "left" | "right";
export type Line = { ring: "near" | "far"; to: string; d: string };

export type Placed = {
  width: number;
  height: number;
  centre: StoneNote & { x: number; y: number; box: Box };
  near: (StoneNote & { side: Side; box: Box })[];
  essays: (StoneNote & { side: Side; box: Box })[];
  far: (StoneNote & { from: string[]; side: Side; box: Box })[];
  lines: Line[];
};

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Where each stone sits, as boxes no two of which meet. `measured` holds the
 * heights the browser drew stones at, by id; without one, a stone's height is
 * guessed from its title. Near stones take turns
 * on the right and the left; the far stones a near stone reaches first hang
 * below it on its side. Each side is centred on this note, so the map grows
 * taller, not wider, as stones are added. Lines run from this note to each
 * near stone and from a near stone to each far stone it reaches first.
 * Essays come after the linked notes in the same turns, with nothing beyond them.
 */
export function placeStones({ centre, near, essays, far }: Stones, measured: Record<string, number> = {}): Placed {
  const groups = [...near, ...essays].map((stone, i) => ({
    stone,
    essay: i >= near.length,
    side: (i % 2 === 0 ? "right" : "left") as Side,
    far: far.filter((farStone) => farStone.from[0] === stone.id),
  }));
  // One stone alone is on the right of this note: the two are then centred together, and do not lean to that side.
  const reach = groups.length === 1 ? gutter + Math.max(nearWidth, groups[0].far.length ? farIndent + farWidth : 0) : 0;
  const centreX = (mapWidth - reach) / 2;
  const nearHeight = ({ id, title }: StoneNote) => measured[id] ?? labelLines(title) * lineHeight + 10;
  const farHeight = ({ id, title }: StoneNote) => measured[id] ?? labelLines(title) * lineHeight + 4;
  const groupHeight = (group: (typeof groups)[number]) =>
    nearHeight(group.stone) +
    group.far.reduce((sum, stone) => sum + (sum ? farGap : nearToFar) + farHeight(stone), 0);
  const packed = (side: Side) => groups.filter((group) => group.side === side).reduce((sum, group) => sum + groupHeight(group), 0);
  const gapsOn = (side: Side) => Math.max(0, groups.filter((group) => group.side === side).length - 1);
  const gapOn = (side: Side) =>
    Math.min(groupGapMost, Math.max(groupGap, (leastHeight - 2 * pad - packed(side)) / Math.max(1, gapsOn(side))));
  const sideHeight = (side: Side) => packed(side) + gapsOn(side) * gapOn(side);
  const centreHeight = labelLines(centre.title, centreLabelWidth) * lineHeight + 8;
  const height = Math.max(leastHeight, Math.ceil(Math.max(sideHeight("left"), sideHeight("right"), centreHeight) + 2 * pad));
  const centreY = height / 2;

  const placedNear: Placed["near"] = [];
  const placedEssays: Placed["essays"] = [];
  const placedFar: Placed["far"] = [];
  const lines: Line[] = [];
  for (const side of ["right", "left"] as Side[]) {
    const inner = side === "right" ? centreX + centreHalf + gutter : centreX - centreHalf - gutter;
    const out = side === "right" ? 1 : -1;
    // A near stone's inner edge, and the dashed spine its far stones hang from.
    const nearX = side === "right" ? inner : inner - nearWidth;
    const farX = side === "right" ? inner + farIndent : inner - farIndent - farWidth;
    const spine = inner + out * 8;
    let y = (height - sideHeight(side)) / 2;
    for (const group of groups.filter((one) => one.side === side)) {
      const top = round(y);
      const nearBox = { x: nearX, y: top, width: nearWidth, height: nearHeight(group.stone) };
      (group.essay ? placedEssays : placedNear).push({ ...group.stone, side, box: nearBox });
      const anchorY = top + 13;
      const bend = round((centreX + inner) / 2);
      lines.push({
        ring: "near",
        to: group.stone.id,
        d: `M ${centreX} ${round(centreY)} C ${bend} ${round(centreY)} ${bend} ${anchorY} ${inner} ${anchorY}`,
      });
      y += nearBox.height;
      for (const [i, stone] of group.far.entries()) {
        y += i === 0 ? nearToFar : farGap;
        const farTop = round(y);
        const farBox = { x: farX, y: farTop, width: farWidth, height: farHeight(stone) };
        placedFar.push({ ...stone, side, box: farBox });
        const dotX = side === "right" ? farX + 5 : farX + farWidth - 5;
        const dotY = farTop + 10;
        lines.push({
          ring: "far",
          to: stone.id,
          d: `M ${spine} ${anchorY} V ${dotY - 6} Q ${spine} ${dotY} ${spine + out * 6} ${dotY} H ${dotX}`,
        });
        y += farBox.height;
      }
      y += gapOn(side);
    }
  }

  // Back in the order given, so the reading order is the writer's.
  const nearOrder = (id: string) => near.findIndex((stone) => stone.id === id);
  const essayOrder = (id: string) => essays.findIndex((stone) => stone.id === id);
  const farOrder = (id: string) => far.findIndex((stone) => stone.id === id);
  return {
    width: mapWidth,
    height,
    centre: {
      ...centre,
      x: centreX,
      y: centreY,
      box: { x: centreX - centreHalf, y: centreY - centreHeight / 2, width: 2 * centreHalf, height: centreHeight },
    },
    near: placedNear.sort((a, b) => nearOrder(a.id) - nearOrder(b.id)),
    essays: placedEssays.sort((a, b) => essayOrder(a.id) - essayOrder(b.id)),
    far: placedFar.sort((a, b) => farOrder(a.id) - farOrder(b.id)),
    lines,
  };
}
