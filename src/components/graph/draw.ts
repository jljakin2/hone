import { passes, type Filter, type PlacedItem, type Shape } from "@/lib/graph/graph";
import type { Loop } from "@/lib/graph/land";
import { type Label, type LabelSet, leading, markSize, tallyGap, tallyMark } from "@/lib/graph/labels";

// Draws one frame of the map on a canvas. Every colour is a design token, read
// from the page (see map-view.ts), so the map follows the theme.

export type Colours = { background: string; foreground: string; muted: string; quiet: string; ring: string };

export type Camera = { x: number; y: number; zoom: number };

export type Frame = {
  camera: Camera;
  width: number;
  height: number;
  colours: Colours;
  font: string;
  coast: Path2D;
  borders: Path2D;
  set: LabelSet;
  /** The names to draw, clear of the panels, and the essays whose card gave way to one. */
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

/** A book standing up, a ring that fills once an atomic essay uses it, or an index card. */
export function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  x: number,
  y: number,
  { width, height }: { width: number; height: number },
  { foreground, background }: Pick<Colours, "foreground" | "background">,
  filled = false,
) {
  ctx.fillStyle = foreground;
  ctx.strokeStyle = foreground;
  ctx.lineWidth = 1.5;
  const [left, top] = [x - width / 2, y - height / 2];
  if (shape === "primitive") {
    ctx.beginPath();
    ctx.arc(x, y, width / 2 - 0.75, 0, Math.PI * 2);
    ctx.fillStyle = filled ? foreground : background;
    ctx.fill();
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  if (shape === "source") {
    ctx.roundRect(left, top, width, height, 1.5);
    ctx.fill();
    ctx.fillStyle = background;
    ctx.fillRect(left + width * 0.26, top + 1, 1, height - 2);
    return;
  }
  ctx.roundRect(left + 0.75, top + 0.75, width - 1.5, height - 1.5, 2);
  ctx.fillStyle = background;
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left + 4, y - height * 0.12);
  ctx.lineTo(left + width - 4, y - height * 0.12);
  ctx.moveTo(left + 4, y + height * 0.2);
  ctx.lineTo(left + width - 7, y + height * 0.2);
  ctx.stroke();
}

export function drawMap(ctx: CanvasRenderingContext2D, frame: Frame) {
  const { camera, width, height, colours, set, selected, filter, back, bare } = frame;
  const { zoom } = camera;
  const at = (item: { x: number; y: number }) => ({ x: item.x * zoom + camera.x, y: item.y * zoom + camera.y });
  const inView = (x: number, y: number, room = 24) => x > -room && y > -room && x < width + room && y < height + room;

  ctx.globalAlpha = 1;
  ctx.fillStyle = colours.muted;
  ctx.fillRect(0, 0, width, height);

  const front = 1 - back;
  // The card beside the item picked says its name.
  const labels = frame.labels.filter((label) => label.type !== "item" || label.item !== selected || label.card);

  // Everything but where the names are: borders and links stop at a name instead
  // of running through it. No two names are near enough for these boxes to meet.
  const clear = new Path2D();
  clear.rect(0, 0, width, height);
  for (const label of labels) {
    const { x, y } = at(label);
    clear.rect(x + label.left - 1.5, y + label.top - 1, label.right - label.left + 3, label.bottom - label.top + 2);
  }

  // The land. It goes with the rest of the map behind the focus view.
  ctx.save();
  ctx.globalAlpha = front;
  ctx.translate(camera.x, camera.y);
  ctx.scale(zoom, zoom);
  ctx.fillStyle = colours.background;
  ctx.fill(frame.coast);
  ctx.restore();
  ctx.save();
  ctx.clip(clear, "evenodd");
  ctx.translate(camera.x, camera.y);
  ctx.scale(zoom, zoom);
  ctx.strokeStyle = colours.ring;
  ctx.lineWidth = 1 / zoom;
  ctx.globalAlpha = front * 0.55;
  ctx.stroke(frame.borders);
  ctx.globalAlpha = front;
  ctx.stroke(frame.coast);
  ctx.restore();

  const near = selected ? new Set([selected, ...selected.near]) : null;
  const bright = (item: PlacedItem) => (near ? near.has(item) : passes(filter, item));
  const faint = near ? 0.3 : 0.18;

  // The links.
  if (front > 0 && (set.level === "titles" || selected)) {
    ctx.save();
    ctx.clip(clear, "evenodd");
    for (const [one, other] of frame.links) {
      const picked = selected !== null && (one === selected || other === selected);
      if (selected && !picked) continue;
      const [a, b] = [at(one), at(other)];
      const [seen, met] = [inView(a.x, a.y), inView(b.x, b.y)];
      if (!seen && !met) continue;
      ctx.strokeStyle = picked ? colours.foreground : colours.ring;
      ctx.lineWidth = picked ? 1.5 : 1;
      ctx.globalAlpha = front * (picked ? 1 : bright(one) && bright(other) ? 0.75 : 0.2);
      ctx.beginPath();
      if (picked || (seen && met)) {
        ctx.setLineDash([]);
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo((a.x + b.x) / 2 - (b.y - a.y) * 0.08, (a.y + b.y) / 2 + (b.x - a.x) * 0.08, b.x, b.y);
      } else {
        // One end is off the screen: a short dashed line points the way.
        const [from, to] = seen ? [a, b] : [b, a];
        const away = Math.hypot(to.x - from.x, to.y - from.y);
        const reach = Math.min(1, 64 / away);
        ctx.setLineDash([2, 3]);
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(from.x + (to.x - from.x) * reach, from.y + (to.y - from.y) * reach);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // The marks.
  for (const item of front > 0 ? set.marks : []) {
    const { x, y } = at(item);
    if (!inView(x, y) || (set.cards.has(item.id) && !bare.has(item.id))) continue;
    ctx.globalAlpha = (bright(item) ? 1 : faint) * front * frame.shown(`mark:${item.id}`);
    if (item === selected) ring(ctx, x, y, colours);
    drawShape(ctx, item.shape, x, y, markSize(item, set.level, set.markScale), colours, item.essays.length > 0);
  }

  // The names.
  for (const label of labels) {
    const { x, y } = at(label);
    const dim = label.type === "item" ? (bright(label.item) ? 1 : faint) : near ? 0.4 : 1;
    ctx.globalAlpha = front * dim * frame.shown(label.key);
    if (ctx.globalAlpha === 0) continue;
    if (label.type === "item" && label.card) card(ctx, label, x, y, colours, label.item === selected);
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

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, colours: Colours) {
  ctx.beginPath();
  ctx.arc(x, y, 14, 0, Math.PI * 2);
  ctx.fillStyle = colours.background;
  ctx.fill();
  ctx.strokeStyle = colours.foreground;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function card(ctx: CanvasRenderingContext2D, label: Label, x: number, y: number, colours: Colours, picked: boolean) {
  ctx.beginPath();
  ctx.roundRect(x + label.left, y + label.top, label.right - label.left, label.bottom - label.top, 6);
  ctx.fillStyle = colours.background;
  ctx.fill();
  ctx.strokeStyle = colours.foreground;
  ctx.lineWidth = picked ? 2.5 : 1.5;
  ctx.stroke();
}

function words(ctx: CanvasRenderingContext2D, label: Label, x: number, y: number, frame: Frame) {
  const { colours, font } = frame;
  const inset = label.type === "item" && label.card ? 12 : 0;
  ctx.textAlign = label.align === "middle" ? "center" : label.align;
  ctx.textBaseline = "alphabetic";
  const from = label.align === "start" ? x + label.left + inset : label.align === "end" ? x + label.right : x + (label.left + label.right) / 2;
  let down = y + label.top + (inset ? 9 : 0);
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = colours.background;
  for (const line of label.lines) {
    ctx.font = `${line.weight} ${line.size}px ${font}`;
    ctx.fillStyle = line.tone === "strong" ? colours.foreground : colours.quiet;
    const base = down + line.size * (leading / 2 + 0.36);
    if (!inset) ctx.strokeText(line.text, from, base);
    ctx.fillText(line.text, from, base);
    down += line.size * leading;
  }
  if (label.type !== "region") return;
  let across = x + label.left;
  const wide = label.tallies.reduce(
    (sum, { shape, count }, at) => sum + (at ? tallyGap.next : 0) + tallyMark[shape] + tallyGap.mark + frame.measure(String(count), 12, 400),
    0,
  );
  across += (label.right - label.left - wide) / 2;
  ctx.font = `400 12px ${font}`;
  ctx.textAlign = "start";
  for (const { shape, count } of label.tallies) {
    const size = { primitive: { width: 9, height: 9 }, source: { width: 8, height: 12 }, essay: { width: 15, height: 10 } }[shape];
    drawShape(ctx, shape, across + tallyMark[shape] / 2, down + 9, size, colours);
    across += tallyMark[shape] + tallyGap.mark;
    ctx.fillStyle = colours.quiet;
    ctx.fillText(String(count), across, down + 13.3);
    across += frame.measure(String(count), 12, 400) + tallyGap.next;
  }
}

function flag(ctx: CanvasRenderingContext2D, item: PlacedItem, { x, y }: { x: number; y: number }, frame: Frame) {
  const { colours, font, width } = frame;
  const text = item.title.length > 90 ? `${item.title.slice(0, 89).trimEnd()}…` : item.title;
  const wide = frame.measure(text, 13, 500) + 16;
  const left = Math.min(Math.max(8, x - wide / 2), Math.max(8, width - wide - 8));
  const top = y < 48 ? y + 16 : y - 42;
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.roundRect(left, top, wide, 26, 6);
  ctx.fillStyle = colours.foreground;
  ctx.fill();
  ctx.fillStyle = colours.background;
  ctx.font = `500 13px ${font}`;
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, left + 8, top + 17.5);
}
