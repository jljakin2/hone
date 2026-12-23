import { passes, type Filter, type PlacedItem, type Shape } from "@/lib/graph/graph";
import type { Land, Loop } from "@/lib/graph/land";
import { type Label, type LabelSet, type LabelStyle, leading, type Line, regionFace, tallyGap, tallyMark } from "@/lib/graph/labels";

// Draws one frame of the map on a canvas. What is drawn, and in what order, is
// here; how each thing looks is the look's. Every colour is a design token,
// read from the page (see map-view.ts), so the map follows the theme.

export const colourNames = ["ground", "shallow", "line", "card", "ink", "quiet", "primitive", "clay", "clay-deep", "clay-soft", "clay-foreground", "shade", "light"] as const;
export type Colours = Record<(typeof colourNames)[number], string> & {
  /** By tint: the land, words and edges on it, and the notes on it. */
  land: string[];
  deep: string[];
  note: string[];
};

export type Camera = { x: number; y: number; zoom: number };
type Ctx = CanvasRenderingContext2D;
type Size = { width: number; height: number };
type At = { x: number; y: number };

export type Scene = {
  camera: Camera;
  width: number;
  height: number;
  colours: Colours;
  level: LabelSet["level"];
};

/** One way of drawing the map. */
export type Look = {
  style: LabelStyle;
  /** Works out once what the ground needs; again when the land or the theme changes. */
  survey: (land: Land<PlacedItem>, colours: Colours) => {
    /** What is under everything, and stays behind the focus view. */
    base: (ctx: Ctx, scene: Scene) => void;
    /** The regions. `clear` is everywhere but where the names are. */
    land: (ctx: Ctx, scene: Scene, clear: Path2D) => void;
  };
  /** An item's mark. `used` is a primitive in an atomic essay. */
  mark: (ctx: Ctx, shape: Shape, at: At, size: Size, colours: Colours, extra: { used: boolean; tint: number; seed: number; level: LabelSet["level"] }) => void;
  /** The card an item becomes close to. */
  card: (ctx: Ctx, item: PlacedItem, box: At & Size, colours: Colours, extra: { tint: number; picked: boolean; seed: number }) => void;
  /** A link: `to` an atomic essay, or picked, it is stronger. */
  link: (ctx: Ctx, a: At, b: At, colours: Colours, extra: { picked: boolean; essay: boolean; seed: number }) => void;
  ring: (ctx: Ctx, at: At, colours: Colours) => void;
  /** What goes behind a region's or a tag's name, if anything does. */
  plate?: (ctx: Ctx, box: At & Size, colours: Colours, tint: number) => void;
  /** The colour of a line of words. */
  ink: (label: Label, line: Line, colours: Colours, tint: number) => string;
};

export type Frame = Scene & {
  look: Look;
  ground: ReturnType<Look["survey"]>;
  items: PlacedItem[];
  tintOf: (regionId: string | null) => number;
  tints: number[];
  font: string;
  set: LabelSet;
  /** The names to draw, clear of the panels, and the items whose card gave way to one. */
  labels: Label[];
  bare: Set<string>;
  selected: PlacedItem | null;
  hovered: PlacedItem | null;
  filter: Filter;
  /** How far the map has stepped back behind the focus view, 0 to 1. */
  back: number;
  /** How far in a name or mark is, 0 to 1, as it appears. */
  shown: (key: string) => number;
  links: (readonly [PlacedItem, PlacedItem])[];
  measure: (text: string, size: number, weight: number) => number;
};

/** The land's edges as one smooth path, in map units. */
export function pathOf(loops: Loop[]): Path2D {
  const path = new Path2D();
  for (const loop of loops) {
    const middle = (at: number) => {
      const [a, b] = [loop[at % loop.length], loop[(at + 1) % loop.length]];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const start = middle(0);
    path.moveTo(start.x, start.y);
    for (let at = 1; at <= loop.length; at++) {
      const [corner, end] = [loop[at % loop.length], middle(at)];
      path.quadraticCurveTo(corner.x, corner.y, end.x, end.y);
    }
    path.closePath();
  }
  return path;
}

/** Runs a drawing in map units. */
export function onMap(ctx: Ctx, { x, y, zoom }: Camera, draw: () => void) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(zoom, zoom);
  draw();
  ctx.restore();
}

/** A number of an item's own, 0 to 1, the same every time: for a tilt or a wobble that never changes. */
export function seedOf(id: string): number {
  let sum = 7;
  for (let at = 0; at < id.length; at++) sum = (sum * 31 + id.charCodeAt(at)) % 9973;
  return sum / 9973;
}

/** Three lines of writing on an index card. */
export function ruled(ctx: Ctx, left: number, top: number, { width, height }: Size, count: number) {
  ctx.beginPath();
  for (let line = 0; line < count; line++) {
    const y = top + ((line + 1) * height) / (count + 1);
    ctx.moveTo(left, y);
    ctx.lineTo(left + width * (line === count - 1 && count > 1 ? 0.6 : 1), y);
  }
  ctx.stroke();
}

export function drawMap(ctx: Ctx, frame: Frame) {
  const { camera, width, height, colours, set, selected, filter, back, bare, look, tintOf } = frame;
  const { zoom } = camera;
  const at = (item: At) => ({ x: item.x * zoom + camera.x, y: item.y * zoom + camera.y });
  const inView = (x: number, y: number, room = 24) => x > -room && y > -room && x < width + room && y < height + room;

  ctx.globalAlpha = 1;
  ctx.fillStyle = colours.ground;
  ctx.fillRect(0, 0, width, height);
  frame.ground.base(ctx, frame);

  const front = 1 - back;
  if (front === 0) return;
  // The card beside the item picked says its name.
  const labels = frame.labels.filter((label) => label.type !== "item" || label.item !== selected || label.card);

  // Everything but where the names are: borders and links stop at a name instead
  // of running through it. No two names are near enough for these boxes to meet.
  const clear = new Path2D();
  clear.rect(0, 0, width, height);
  const boxes = labels.map((label) => {
    const { x, y } = at(label);
    return { left: x + label.left - 2, top: y + label.top - 2, right: x + label.right + 2, bottom: y + label.bottom + 2 };
  });
  for (const { left, top, right, bottom } of boxes) clear.rect(left, top, right - left, bottom - top);

  ctx.save();
  ctx.globalAlpha = front;
  frame.ground.land(ctx, frame, clear);
  ctx.restore();

  const near = selected ? new Set([selected, ...selected.near]) : null;
  const bright = (item: PlacedItem) => (near ? near.has(item) : passes(filter, item));
  const faint = near ? 0.28 : 0.16;

  // The links.
  if (set.level === "titles" || selected) {
    ctx.save();
    ctx.clip(clear, "evenodd");
    for (const [one, other] of frame.links) {
      const picked = selected !== null && (one === selected || other === selected);
      if (selected && !picked) continue;
      const [a, b] = [at(one), at(other)];
      const [seen, met] = [inView(a.x, a.y), inView(b.x, b.y)];
      if (!seen && !met) continue;
      const extra = { picked, essay: one.shape === "essay" || other.shape === "essay", seed: seedOf(one.id + other.id) };
      ctx.globalAlpha = front * (picked ? 1 : bright(one) && bright(other) ? 0.8 : 0.2);
      if (picked || (seen && met)) look.link(ctx, a, b, colours, extra);
      else {
        // One end is off the screen: the link sets off that way and fades out.
        const [from, to] = seen ? [a, b] : [b, a];
        const reach = Math.min(1, 90 / Math.hypot(to.x - from.x, to.y - from.y));
        const end = { x: from.x + (to.x - from.x) * reach, y: from.y + (to.y - from.y) * reach };
        ctx.beginPath();
        const fade = ctx.createLinearGradient(from.x, from.y, end.x, end.y);
        const colour = extra.essay ? colours.clay : colours.line;
        fade.addColorStop(0, colour);
        fade.addColorStop(1, `color-mix(in oklab, ${colour} 0%, transparent)`);
        ctx.strokeStyle = fade;
        ctx.lineWidth = 1.25;
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const mark = (item: PlacedItem, x: number, y: number) =>
    look.mark(ctx, item.shape, { x, y }, set.size(item), colours, { used: item.essays.length > 0, tint: tintOf(item.regionId), seed: seedOf(item.id), level: set.level });

  // From far off, everything there is, as a texture: what each region holds is
  // seen before it is read. A mark that would sit under a name is left out.
  if (set.level === "topics") {
    const own = new Set(set.marks);
    const order: Record<Shape, number> = { primitive: 0, source: 1, essay: 2 };
    for (const item of [...frame.items].sort((a, b) => order[a.shape] - order[b.shape])) {
      if (own.has(item)) continue;
      const { x, y } = at(item);
      if (!inView(x, y) || boxes.some((box) => x > box.left - 4 && x < box.right + 4 && y > box.top - 3 && y < box.bottom + 3)) continue;
      ctx.globalAlpha = front * (bright(item) ? 1 : faint);
      mark(item, x, y);
    }
  }

  // The marks.
  for (const item of set.marks) {
    const { x, y } = at(item);
    if (!inView(x, y) || (set.cards.has(item.id) && !bare.has(item.id))) continue;
    ctx.globalAlpha = (bright(item) ? 1 : faint) * front * frame.shown(`mark:${item.id}`);
    if (item === selected) look.ring(ctx, { x, y }, colours);
    mark(item, x, y);
  }

  // The names.
  for (const label of labels) {
    const { x, y } = at(label);
    const dim = label.type === "item" ? (bright(label.item) ? 1 : faint) : near ? 0.4 : 1;
    ctx.globalAlpha = front * dim * frame.shown(label.key);
    if (ctx.globalAlpha === 0) continue;
    if (label.type === "item" && label.card) {
      const { item } = label;
      const box = { x: x + label.left, y: y + label.top, width: label.right - label.left, height: label.bottom - label.top };
      look.card(ctx, item, box, colours, { tint: tintOf(item.regionId), picked: item === selected, seed: seedOf(item.id) });
    }
    words(ctx, label, x, y, frame);
  }

  // The item under the pointer is always named, over whatever is there.
  const { hovered } = frame;
  if (hovered && !back) {
    const label = labels.find((one) => one.type === "item" && one.item === hovered);
    const whole = label?.lines.filter((line) => line.tone === "strong").map((line) => line.text).join(" ") === hovered.title;
    if (!whole) flag(ctx, hovered, at(hovered), frame);
  }
  ctx.globalAlpha = 1;
}

function words(ctx: Ctx, label: Label, x: number, y: number, frame: Frame) {
  const { colours, font, look } = frame;
  const tint = label.type === "item" ? frame.tintOf(label.item.regionId) : frame.tints[label.region];
  const form = label.type === "item" ? label.card : null;
  const { padX, padY } = regionFace(look.style, frame.set.small);
  const pad = label.type === "region" ? padY : 0;
  let down = y + label.top + (form ? form.top : pad);
  if (label.type === "region" && look.plate) {
    const tall = label.lines.filter((line) => line.tone === "strong").reduce((sum, line) => sum + line.size * leading, 0) + 2 * pad;
    const wide = Math.max(...label.lines.map((line) => frame.measure(line.text, line.size, line.weight))) + 2 * padX;
    look.plate(ctx, { x: x + (label.left + label.right - wide) / 2, y: y + label.top, width: wide, height: tall }, colours, tint);
  }
  ctx.textBaseline = "alphabetic";
  label.lines.forEach((line, index) => {
    ctx.font = `${line.weight} ${line.size}px ${font}`;
    ctx.letterSpacing = `${(line.tracking ?? 0) * line.size}px`;
    ctx.fillStyle = look.ink(label, line, colours, tint);
    ctx.textAlign = label.align === "middle" ? "center" : label.align;
    const from = form ? x + label.left + form.left : label.align === "start" ? x + label.left : label.align === "end" ? x + label.right : x + (label.left + label.right) / 2;
    // A card's last line, what it is, sits at its foot.
    const foot = form && index === label.lines.length - 1 ? y + label.bottom - form.bottom - line.size * leading : down;
    ctx.fillText(line.text, from, foot + line.size * (leading / 2 + 0.36));
    down += line.size * leading;
    if (line.tone === "strong" && label.lines[index + 1]?.tone !== "strong") down += pad;
  });
  ctx.letterSpacing = "0px";
  if (label.type !== "region") return;
  down += look.plate ? 2 : 0;
  let across = x + label.left;
  const wide = label.tallies.reduce(
    (sum, { shape, count }, at) => sum + (at ? tallyGap.next : 0) + tallyMark[shape] + tallyGap.mark + frame.measure(String(count), 12, 500),
    0,
  );
  across += (label.right - label.left - wide) / 2;
  ctx.font = `500 12px ${font}`;
  ctx.textAlign = "start";
  for (const { shape, count } of label.tallies) {
    const size = { primitive: { width: 8, height: 8 }, source: { width: 7, height: 11 }, essay: { width: 14, height: 10 } }[shape];
    look.mark(ctx, shape, { x: across + tallyMark[shape] / 2, y: down + 9 }, size, colours, { used: false, tint, seed: 0.5, level: "tags" });
    across += tallyMark[shape] + tallyGap.mark;
    ctx.fillStyle = look.ink(label, { text: "", size: 12, weight: 500, tone: "quiet" }, colours, tint);
    ctx.fillText(String(count), across, down + 13.3);
    across += frame.measure(String(count), 12, 500) + tallyGap.next;
  }
}

function flag(ctx: Ctx, item: PlacedItem, { x, y }: At, frame: Frame) {
  const { colours, font, width } = frame;
  const text = item.title.length > 90 ? `${item.title.slice(0, 89).trimEnd()}…` : item.title;
  const wide = frame.measure(text, 13, 500) + 16;
  const left = Math.min(Math.max(8, x - wide / 2), Math.max(8, width - wide - 8));
  const top = y < 48 ? y + 16 : y - 42;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, wide, 26, 6);
  ctx.fillStyle = colours.ink;
  ctx.fill();
  ctx.fillStyle = colours.ground;
  ctx.font = `500 13px ${font}`;
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, left + 8, top + 17.5);
}
