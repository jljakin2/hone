import { byWeight, type Filter, passes, type PlacedItem, type Shape } from "./graph";
import type { Land } from "./land";
import { nameLine, nameSize, type Point } from "./regions";

// Decides which names the map shows at a zoom, and where. Zooms are cut into
// steps. Within a step every name keeps one place beside its item, checked not
// to touch another at either end of the step, and so nowhere between. Nothing
// here knows what part of the map is on screen, so panning never moves a name.

export const levels = ["topics", "tags", "titles"] as const;
export type Level = (typeof levels)[number];

const tagsFrom = 0.36;
const titlesFrom = 0.95;
/** Where each level's button goes. Topics is the whole map, so its zoom depends on the window. */
export const levelZoom = { tags: 0.6, titles: 1.5 } as const;
export const closest = 3.2;

const stepsPerLevel = 6;
const ratio = (titlesFrom / tagsFrom) ** (1 / stepsPerLevel);

/** The step a zoom falls in, and the zooms it runs between. */
export function stepOf(zoom: number): number {
  return Math.floor(Math.log(zoom / tagsFrom) / Math.log(ratio) + 1e-9);
}
export const stepStart = (step: number) => tagsFrom * ratio ** step;

export function levelOf(step: number): Level {
  return step < 0 ? "topics" : step < stepsPerLevel ? "tags" : "titles";
}

export type Measure = (text: string, size: number, weight: number) => number;
export type Tone = "strong" | "quiet";
/** `tracking` is the space added between letters, as a share of their size. */
export type Line = { text: string; size: number; weight: number; tone: Tone; tracking?: number };

type Face = { weight: number; caps?: boolean; tracking?: number };
/** An item drawn as a card with its title on it: how wide and long the title may run, and the room round it. */
export type CardForm = { text: number; most: number; size: number; left: number; right: number; top: number; bottom: number; width?: number; height?: number };
/** What a look decides about names and marks, before they are placed. */
export type LabelStyle = {
  /** `by` is the size of a region's name against its usual size; the pads are room for a plate behind it. */
  region: Face & { by: number; padX: number; padY: number };
  tag: Face;
  /** The shapes that become cards close to. */
  cards: Partial<Record<Shape, CardForm>>;
  mark: (item: PlacedItem, level: Level) => { width: number; height: number };
};

/** A box pinned to a point on the map, its edges in pixels from that point. */
type Box = Point & { left: number; top: number; right: number; bottom: number };

export type Label = Box & {
  key: string;
  align: "start" | "middle" | "end";
  lines: Line[];
} & (
    | { type: "region"; region: number; tallies: { shape: Shape; count: number }[] }
    | { type: "tag"; tagId: string; region: number }
    // `card` is an item drawn as a card with its title on it.
    | { type: "item"; item: PlacedItem; card: CardForm | null }
  );

/** `size` is how big an item's mark is drawn: smaller on a small window with all of the map in it. */
export type LabelSet = { labels: Label[]; level: Level; marks: PlacedItem[]; cards: Set<string>; small: boolean; size: (item: PlacedItem) => { width: number; height: number } };

/** The space between a region's letters and round its name, drawn in on a small window. */
export function regionFace({ region: { tracking = 0, padX, padY } }: LabelStyle, small: boolean) {
  return small ? { tracking: tracking / 3, padX: padX / 2.5, padY: padY / 4 } : { tracking, padX, padY };
}

/** The boxes already taken, found by where on the map they reach. */
class Taken {
  private cells = new Map<string, Box[]>();
  private size: number;
  constructor(
    private from: number,
    private to: number,
  ) {
    this.size = 90 / from;
  }

  private cover(box: Box, pad: number) {
    const { from, to, size } = this;
    const [left, right] = [Math.min((box.left - pad) / from, (box.left - pad) / to), Math.max((box.right + pad) / from, (box.right + pad) / to)];
    const [top, bottom] = [Math.min((box.top - pad) / from, (box.top - pad) / to), Math.max((box.bottom + pad) / from, (box.bottom + pad) / to)];
    return [box.x + left, box.y + top, box.x + right, box.y + bottom].map((value) => Math.floor(value / size));
  }

  add(box: Box) {
    const [left, top, right, bottom] = this.cover(box, 0);
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) {
        const cell = this.cells.get(`${x},${y}`);
        if (cell) cell.push(box);
        else this.cells.set(`${x},${y}`, [box]);
      }
    }
  }

  /** `own` is a card asking, which may cover the mark it stands for. */
  free(box: Box, pad = 3, own = false): boolean {
    const { from, to } = this;
    const [left, top, right, bottom] = this.cover(box, pad);
    for (let x = left; x <= right; x++) {
      for (let y = top; y <= bottom; y++) {
        for (const other of this.cells.get(`${x},${y}`) ?? []) {
          if (own && other.x === box.x && other.y === box.y) continue;
          const [dx, dy] = [other.x - box.x, other.y - box.y];
          // Clear on the same side at both ends of the step is clear all the way.
          const before = (gap: number, a: number, b: number) => a + pad <= b + gap * from && a + pad <= b + gap * to;
          const after = (gap: number, a: number, b: number) => a - pad >= b + gap * from && a - pad >= b + gap * to;
          const clear =
            before(dx, box.right, other.left) || after(dx, box.left, other.right) || before(dy, box.bottom, other.top) || after(dy, box.top, other.bottom);
          if (!clear) return false;
        }
      }
    }
    return true;
  }
}

const leading = 1.3;

/** Breaks a title into lines no wider than `width`, the last one cut short if there are more than `most`. */
export function wrap(text: string, size: number, weight: number, width: number, most: number, measure: Measure): string[] {
  const fits = (line: string) => measure(line, size, weight) <= width;
  const cut = (line: string) => {
    let short = line;
    while (short && !fits(`${short}…`)) short = short.slice(0, -1);
    return `${short.trimEnd()}…`;
  };
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (fits(longer)) line = longer;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  lines.push(line);
  const shown = lines.slice(0, most).map((one) => (fits(one) ? one : cut(one)));
  if (lines.length > most && !shown[most - 1].endsWith("…")) shown[most - 1] = cut(lines[most - 1]);
  return shown;
}

function sizeOf(lines: Line[], measure: Measure) {
  return {
    width: Math.max(...lines.map((line) => measure(line.text, line.size, line.weight) + (line.tracking ?? 0) * line.size * line.text.length)),
    height: lines.reduce((sum, line) => sum + line.size * leading, 0),
  };
}

export type LabelRequest = {
  step: number;
  items: PlacedItem[];
  land: Land<PlacedItem>;
  tagName: (id: string) => string;
  filter: Filter;
  /** The item picked, named before anything else, with what it is linked to. */
  selected: PlacedItem | null;
  measure: Measure;
  style: LabelStyle;
};

export type TagSpot = Point & { tagId: string; region: number; count: number };

/** The tags inside each region: where the items under one gather, and how many there are. */
export function tagSpots(land: Land<PlacedItem>): TagSpot[] {
  return land.regions
    .flatMap((region, index) => {
      const members = new Map<string, PlacedItem[]>();
      for (const item of region.items) {
        for (const tag of item.tagIds) if (tag !== region.id) members.set(tag, [...(members.get(tag) ?? []), item]);
      }
      return [...members]
        .filter(([, items]) => items.length > 1)
        .map(([tagId, items]) => {
          // The item with the most of the others round it, not the middle, which may be nobody's.
          let best = items[0];
          let least = Infinity;
          for (const one of items) {
            const away = items.reduce((sum, other) => sum + Math.min(700, Math.hypot(one.x - other.x, (one.y - other.y) * 1.75)), 0);
            if (away < least) [least, best] = [away, one];
          }
          return { tagId, region: index, count: items.length, x: best.x, y: best.y };
        });
    })
    .sort((a, b) => b.count - a.count || (a.tagId < b.tagId ? -1 : 1) || a.region - b.region);
}

export function placeLabels(request: LabelRequest & { spots: TagSpot[] }): LabelSet {
  const { step, items, land, filter, selected, measure, style } = request;
  const [from, to] = [stepStart(step), stepStart(step + 1)];
  const level = levelOf(step);
  const taken = new Taken(from, to);
  const labels: Label[] = [];
  const cards = new Set<string>();
  const keep = (label: Label) => {
    taken.add(label);
    labels.push(label);
  };

  // 1. The regions, the biggest first. On a small window the map is seen from
  // further off than its clearings were made for, so the names shrink with it,
  // all alike, until every region has its name.
  const scale = Math.min(1, Math.max(0.55, from / land.zoom));
  // Too far off for a count of each shape, there is one count of them all.
  const small = scale < 0.75;
  const countOf = ({ items: own }: (typeof land.regions)[number]) =>
    level !== "topics" ? null : filter !== "everything" ? filterNote(own, filter) : small ? `${own.length}` : null;
  const nameRegion = (region: (typeof land.regions)[number], index: number, by: number, boxes: Taken): Label | null => {
    const tallies = level === "topics" && !small ? regionTallies(region.items, filter) : [];
    const note = countOf(region);
    const { weight, caps } = style.region;
    const { tracking, padX, padY } = regionFace(style, small);
    const size = Math.max(style.region.by < 1 && small ? 9 : 10, Math.round(nameSize(region.items.length) * scale * by * style.region.by));
    // On its spot, or a little off it, or without its count.
    for (const under of note ? [note, null] : [null]) {
      const lines: Line[] = wrap(caps ? region.name.toUpperCase() : region.name, size, weight, size * nameLine * 0.6, 2, measure).map((text) => ({ text, size, weight, tracking, tone: "strong" }));
      if (under) lines.push({ text: under, size: Math.min(12, size + 1), weight: 400, tone: "quiet" });
      const { width, height } = sizeOf(lines, measure);
      const wide = Math.max(width + 2 * padX, tallyWidth(tallies, measure));
      const tall = height + 2 * padY + (tallies.length ? 18 : 0);
      for (const [dx, dy] of [[0, 0], [0, -10], [0, 10], [-12, 0], [12, 0], [0, -20], [0, 20], [-20, -12], [20, -12], [-20, 12], [20, 12]]) {
        const label: Label = {
          type: "region",
          key: `region:${region.id}`,
          region: index,
          tallies,
          lines,
          align: "middle",
          x: region.spot.x,
          y: region.spot.y,
          left: dx - wide / 2,
          right: dx + wide / 2,
          top: dy - tall / 2,
          bottom: dy + tall / 2,
        };
        if (boxes.free(label)) return label;
      }
    }
    return null;
  };
  let named: (Label | null)[] = [];
  const counted = (label: Label, index: number) => label.lines.some((line) => line.tone === "quiet") || countOf(land.regions[index]) === null;
  for (const by of [1, 0.85, 0.72, 0.6]) {
    const boxes = new Taken(from, to);
    named = land.regions.map((region, index) => {
      const label = nameRegion(region, index, by, boxes);
      if (label) boxes.add(label);
      return label;
    });
    if (named.every((label, index) => label && counted(label, index))) break;
  }
  named.forEach((label) => label && keep(label));

  // 2. The marks, which no name may cover. From far off only the ones the
  // writer asked about are drawn, and the ones named below.
  const near = selected ? new Set([selected, ...selected.near]) : null;
  const asked = (item: PlacedItem) => (near ? near.has(item) : filter !== "everything" && passes(filter, item));
  const markScale = level === "topics" ? Math.min(1, Math.max(0.5, from / land.zoom)) : 1;
  const sizeFor = (item: PlacedItem) => {
    const { width, height } = style.mark(item, level);
    return { width: width * markScale, height: height * markScale };
  };
  const marked = level === "topics" ? items.filter(asked) : items;
  const markBox = (item: PlacedItem): Box => {
    const { width, height } = sizeFor(item);
    return { x: item.x, y: item.y, left: -width / 2, right: width / 2, top: -height / 2, bottom: height / 2 };
  };
  // A mark under a region's name, as can happen on a small window, gives way to it.
  const names = labels.slice();
  const covered = new Taken(from, to);
  names.forEach((label) => covered.add(label));
  const shown = marked.filter((item) => near?.has(item) || covered.free(markBox(item), 2));

  const ranked = [...items].sort(byWeight);
  // Seen from far off, the source that gave the most stands for its region.
  const landmarks =
    level === "topics" && !small && !near && filter === "everything"
      ? land.regions.flatMap(({ items: own }) => ranked.filter((item) => item.shape === "source" && item.primitives.length > 1 && own.includes(item)).sort((a, b) => b.primitives.length - a.primitives.length).slice(0, 1))
      : [];
  if (level === "titles") {
    // Close to, an item is a card with its title on it, wherever there is room for one.
    const others = new Taken(from, to);
    shown.forEach((item) => others.add(markBox(item)));
    for (const item of [...ranked].sort((a, b) => Number(b === selected) - Number(a === selected) || Number(near?.has(b) ?? 0) - Number(near?.has(a) ?? 0))) {
      const form = style.cards[item.shape];
      if (!form) continue;
      const lines = titleLines(item, form.text, form.most, level, measure, form.size);
      const { width, height } = sizeOf(lines, measure);
      const wide = Math.max(form.width ?? 0, width + form.left + form.right);
      const tall = Math.max(form.height ?? 0, height + form.top + form.bottom);
      const box = { x: item.x, y: item.y, left: -wide / 2, right: wide / 2, top: -tall / 2, bottom: tall / 2 };
      if (!taken.free(box) || !others.free(box, 3, true)) continue;
      cards.add(item.id);
      keep({ ...box, type: "item", key: `item:${item.id}`, item, card: form, lines, align: "start" });
    }
  }
  for (const item of shown) if (!cards.has(item.id)) taken.add(markBox(item));

  const titled = new Set(cards);
  /** Tries every side of an item, with the whole title, then a narrower one, then a cut one. */
  const nameItem = (item: PlacedItem, allowed: (box: Box) => boolean = () => true) => {
    if (titled.has(item.id)) return true;
    const mark = item === selected ? { width: 24, height: 24 } : sizeFor(item);
    // Seen from further off, a title is whole or not there.
    const shapes = { titles: [[168, 3], [112, 3], [112, 1]], tags: [[150, 2], [104, 3]], topics: [[150, 2], [104, 3]] }[level];
    for (const [wide, most] of shapes) {
      const lines = titleLines(item, wide, most, level, measure);
      if (level !== "titles" && lines.some((line) => line.text.endsWith("…"))) continue;
      // Cut to a word like "The…" it would say nothing.
      if (lines[0].text.endsWith("…") && lines[0].text.length < 9) continue;
      const { width, height } = sizeOf(lines, measure);
      for (const { left, top, align } of sides(width, height, mark)) {
        const box = { x: item.x, y: item.y, left, top, right: left + width, bottom: top + height };
        if (!taken.free(box) || !allowed(box)) continue;
        titled.add(item.id);
        keep({ ...box, type: "item", key: `item:${item.id}`, item, card: null, lines, align });
        return true;
      }
    }
    return false;
  };

  // 3. The item picked and everything it is linked to.
  if (selected) [selected, ...selected.near].forEach((item) => nameItem(item));
  // Its name stays on its own ground, so it is never read as the next region's.
  for (const item of landmarks) {
    const home = land.regionAt(item.x, item.y);
    nameItem(item, (box) =>
      [box.left, 0, box.right].every((x) => [box.top, box.bottom].every((y) => land.regionAt(item.x + x / from, item.y + y / from) === home)),
    );
  }

  // 4. The tags inside the regions.
  if (level !== "topics") {
    for (const spot of request.spots) {
      const { weight, caps, tracking } = style.tag;
      // A tag with more under it is written bigger.
      const size = Math.round((level === "tags" ? 12 + Math.min(4, spot.count / 6) : 15) - (caps ? 1.5 : 0));
      const name = request.tagName(spot.tagId);
      const lines: Line[] = [{ text: `${caps ? name.toUpperCase() : name} ${spot.count}`, size, weight, tracking, tone: "quiet" }];
      const { width, height } = sizeOf(lines, measure);
      // Out from where its items gather, in a spiral, to the first clear spot.
      for (let turn = 0; turn < 48; turn++) {
        const [dx, dy] = [Math.cos(turn * 2.4) * turn * 3.4, Math.sin(turn * 2.4) * turn * 2];
        const box = { x: spot.x, y: spot.y, left: dx - width / 2, right: dx + width / 2, top: dy - height / 2, bottom: dy + height / 2 };
        if (!taken.free(box, 5)) continue;
        keep({ ...box, type: "tag", key: `tag:${spot.region}:${spot.tagId}`, tagId: spot.tagId, region: spot.region, lines, align: "middle" });
        break;
      }
    }
  }

  // 5. Everything else, the most connected first.
  // From far off there is none: a few titles would say those items matter more than the rest.
  if (level !== "topics") {
    // Halfway in, a primitive waits its turn until it has links to speak of.
    const links = level === "titles" ? 0 : step < 3 ? 3 : 2;
    const bright = (item: PlacedItem) => passes(filter, item);
    for (const item of ranked) {
      if (selected && level === "tags") break;
      if (!bright(item)) continue;
      if (item.shape === "primitive" && item.near.length < links && filter === "everything") continue;
      nameItem(item);
    }
  }
  return { labels, level, marks: [...shown, ...landmarks.filter((item) => titled.has(item.id))], cards, small, size: sizeFor };
}

export type Rect = { left: number; top: number; right: number; bottom: number };

const meet = (a: Rect, b: Rect, room: number) =>
  a.left < b.right + room && a.right > b.left - room && a.top < b.bottom + room && a.bottom > b.top - room;

/**
 * The names in the window, clear of the panels over it. One that a panel would
 * cover goes to a free side of its item, a region's name slides out from under,
 * and one with nowhere to go is left out. `bare` are the atomic essays whose
 * card is covered, drawn as their mark instead.
 */
export function clearOfPanels(
  set: LabelSet,
  at: (point: Point) => Point,
  window: { width: number; height: number },
  panels: Rect[],
): { labels: Label[]; bare: Set<string> } {
  const screen = { left: 0, top: 0, right: window.width, bottom: window.height };
  const bare = new Set<string>();
  const rectOf = (label: Label): Rect => {
    const { x, y } = at(label);
    return { left: x + label.left, top: y + label.top, right: x + label.right, bottom: y + label.bottom };
  };
  const seen = set.labels.flatMap((label) => {
    const rect = rectOf(label);
    return meet(rect, screen, 0) ? [{ label, rect, under: panels.filter((panel) => meet(rect, panel, 4)) }] : [];
  });
  const labels = seen.filter(({ under }) => !under.length).map(({ label }) => label);
  const hidden = seen.filter(({ under }) => under.length);
  if (!hidden.length) return { labels, bare };

  const taken = labels.map(rectOf);
  const markRect = (item: PlacedItem): Rect => {
    const { x, y } = at(item);
    const { width, height } = set.size(item);
    return { left: x - width / 2, top: y - height / 2, right: x + width / 2, bottom: y + height / 2 };
  };
  const marks = set.marks.flatMap((item) => {
    const rect = markRect(item);
    return !set.cards.has(item.id) && meet(rect, screen, 200) ? [rect] : [];
  });
  const free = (rect: Rect) =>
    rect.left >= 4 && rect.right <= window.width - 4 && rect.top >= 4 && rect.bottom <= window.height - 4 &&
    ![panels, taken].some((list) => list.some((one) => meet(rect, one, 4))) &&
    !marks.some((one) => meet(rect, one, 1));

  for (const { label, rect, under } of hidden) {
    const [width, height] = [label.right - label.left, label.bottom - label.top];
    const spots: { left: number; top: number; align: Label["align"] }[] = [];
    if (label.type === "region") {
      for (const panel of under) {
        for (const [dx, dy] of [
          [0, panel.top - 5 - rect.bottom],
          [0, panel.bottom + 5 - rect.top],
          [panel.right + 5 - rect.left, 0],
          [panel.left - 5 - rect.right, 0],
        ]) {
          if (Math.hypot(dx, dy) < 110) spots.push({ left: label.left + dx, top: label.top + dy, align: label.align });
        }
      }
      spots.sort((a, b) => Math.hypot(a.left - label.left, a.top - label.top) - Math.hypot(b.left - label.left, b.top - label.top));
    } else if (label.type === "item") {
      if (label.card) {
        bare.add(label.item.id);
        continue;
      }
      spots.push(...sides(width, height, set.size(label.item)));
    }
    const { x, y } = at(label);
    const spot = spots.find(({ left, top }) => free({ left: x + left, top: y + top, right: x + left + width, bottom: y + top + height }));
    if (!spot) continue;
    const moved: Label = { ...label, ...spot, right: spot.left + width, bottom: spot.top + height };
    labels.push(moved);
    taken.push(rectOf(moved));
  }
  return { labels, bare };
}

/** The places a title can go round its mark, the best first. */
function sides(width: number, height: number, mark: { width: number; height: number }) {
  const [w, h] = [mark.width / 2, mark.height / 2];
  return (
    [
      [w + 6, -height / 2, "start"],
      [-w - 6 - width, -height / 2, "end"],
      [-width / 2, h + 4, "middle"],
      [-width / 2, -h - 4 - height, "middle"],
      [w + 3, h - 2, "start"],
      [w + 3, -h - height + 2, "start"],
      [-w - 3 - width, h - 2, "end"],
      [-w - 3 - width, -h - height + 2, "end"],
    ] as const
  ).map(([left, top, align]) => ({ left, top, align }));
}

function titleLines(item: PlacedItem, width: number, most: number, level: Level, measure: Measure, size = level === "titles" ? 13 : level === "tags" ? 12 : 11): Line[] {
  const weight = item.shape === "source" ? 600 : item.shape === "essay" ? 500 : 400;
  const lines: Line[] = wrap(item.title, size, weight, width, most, measure).map((text) => ({ text, size, weight, tone: "strong" }));
  if (level === "titles") lines.push({ text: note(item), size: size - 1.5, weight: 400, tone: "quiet" });
  return lines;
}

/** "1 primitive", "3 atomic essays". */
export function tally(count: number, shape: Shape): string {
  const one = { source: "source", primitive: "primitive", essay: "atomic essay" }[shape];
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

function note(item: PlacedItem): string {
  if (item.shape === "primitive") return item.label;
  if (item.shape === "essay") return tally(item.primitives.length, "primitive");
  return `${item.label} · ${tally(item.primitives.length, "primitive")}`;
}

function regionTallies(items: PlacedItem[], filter: Filter) {
  if (filter !== "everything") return [];
  return (["primitive", "source", "essay"] as const)
    .map((shape) => ({ shape, count: items.filter((item) => item.shape === shape).length }))
    .filter(({ count }) => count);
}

function filterNote(items: PlacedItem[], filter: Filter): string | null {
  const pool = filter === "unused" ? "primitive" : filter === "empty" ? "source" : null;
  const all = pool ? items.filter((item) => item.shape === pool) : items;
  if (!all.length) return null;
  return `${items.filter((item) => passes(filter, item)).length} of ${all.length}`;
}

export const tallyMark = { primitive: 9, source: 9, essay: 15 } as const;
const tallyGap = { mark: 4, next: 11 };

/** How wide the row of counts under a region's name is. */
export function tallyWidth(tallies: { shape: Shape; count: number }[], measure: Measure): number {
  return tallies.reduce(
    (sum, { shape, count }, at) => sum + (at ? tallyGap.next : 0) + tallyMark[shape] + tallyGap.mark + measure(String(count), 12, 400),
    0,
  );
}
export { tallyGap, leading };
