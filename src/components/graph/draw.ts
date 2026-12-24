import { type Layer, layerOf, layers, type PlacedItem } from "@/lib/graph/graph";
import { titleLeading, titleSize, type Words } from "@/lib/graph/titles";

import { fillToken, hexagon, squareHalf } from "./shapes";

// The graph is drawn on one canvas, as Obsidian draws its own: small filled
// shapes with no outline, thin grey straight lines, quiet titles beneath. The
// lines follow the zoom as a map's roads do: none from all the way out, the
// ones between well linked items a step in, then all of them, heavier and
// darker between the well linked, and every one clear close in. Only what is
// on the screen is drawn, and like marks share a path, so 700 items and their
// lines are a few dozen fills and strokes.

export type Paint = {
  board: string;
  line: string;
  ink: string;
  accent: string;
  text: string;
  muted: string;
  fill: Record<Layer, string>;
  family: string;
};

/** The colours and the type, read off the page's tokens, so the theme is the page's. */
export function readPaint(element: HTMLElement): Paint {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    board: token("--graph-board"),
    line: token("--graph-line"),
    ink: token("--graph-ink"),
    accent: token("--graph-accent"),
    text: token("--foreground"),
    muted: token("--muted-foreground"),
    fill: Object.fromEntries(layers.map((layer) => [layer, token(fillToken[layer])])) as Record<Layer, string>,
    family: style.fontFamily,
  };
}

export type Camera = { x: number; y: number; zoom: number };

export type DrawnTitle = { item: PlacedItem; words: Words; alpha: number; on: boolean; strong: boolean };

/** Every link once: its two ends by item number, and how well linked the two are, from 0 to 1. */
export type Links = { from: Uint32Array; to: Uint32Array; weight: Float32Array };

export type View = {
  width: number;
  height: number;
  /** Device pixels to a CSS pixel. */
  ratio: number;
  camera: Camera;
  /** The zoom that shows the whole graph, where no line is drawn. */
  whole: number;
  items: PlacedItem[];
  links: Links;
  /** By item number: its layer is switched off. */
  off: Uint8Array;
  /** By item number: what a tag or a filter keeps at full strength. Null when neither is on. */
  bright: Uint8Array | null;
  /** By item number: what the item pointed at or picked lights up, as how many steps of links off it is, the item itself counting as one step. Zero is unlit; null when nothing is lit. */
  lit: Uint8Array | null;
  /** By link number: the step of a lit line, or zero. */
  litLinks: Uint8Array | null;
  /** By item number: two steps from what is picked and reached through this many of what it is linked to. */
  shared: Uint8Array | null;
  /** The path walked from item to item, the first walked first. */
  trail: PlacedItem[];
  /** How far the rest has faded, from 0 to 1. */
  dim: number;
  picked: PlacedItem | null;
  hovered: PlacedItem | null;
  titles: DrawnTitle[];
  /** The writer's own settings: how large the nodes and how thick the lines, where 1 is the usual. */
  nodeSize: number;
  lineWidth: number;
};

const faded = 0.16;
/** How strongly what is lit is drawn, by its step: the nearest full, each step on lighter. */
const stepTone = [1, 1, 0.72, 0.46];
const lineTone = [0, 0.95, 0.6, 0.34];

const smooth = (value: number) => {
  const held = Math.min(1, Math.max(0, value));
  return held * held * (3 - 2 * held);
};

/** How far a node reaches on the screen. It grows with the zoom, a little slower, so from far off a dot is still a dot. */
export const reachOf = (item: PlacedItem, zoom: number, nodeSize: number) => Math.max(1.4, item.r * nodeSize * zoom ** 0.62);

/** How far in the graph is, in doublings of the zoom that shows all of it. */
export const stepsIn = (zoom: number, whole: number) => Math.log2(zoom / whole);

/**
 * A line's darkness and width by how well linked its ends are and how far in
 * the graph is. All the way out there is none. A step in, only the lines
 * between well linked items, very light. Further in all of them, each as heavy
 * as its ends are linked. Closest, every one is clear.
 */
export function lineLook(weight: number, inward: number): { tone: number; wide: number } {
  const shown = smooth((inward - (1.55 - 1.15 * weight)) / 0.4);
  if (!shown) return { tone: 0, wide: 0 };
  const close = smooth((inward - 1.7) / 0.8);
  const light = 0.4 + 0.6 * smooth((inward - 0.6) / 1.0);
  const tone = 0.2 + 0.4 * weight;
  const wide = 0.7 + 0.6 * weight;
  return { tone: shown * light * (tone + (0.85 - tone) * close), wide: wide + (1.1 - wide) * close };
}

function outline(path: Path2D, shape: PlacedItem["shape"], x: number, y: number, reach: number) {
  if (shape === "source") {
    const half = reach * squareHalf;
    path.roundRect(x - half, y - half, half * 2, half * 2, half * 0.3);
  } else if (shape === "essay") {
    const corners = hexagon(x, y, reach);
    path.moveTo(corners[0][0], corners[0][1]);
    for (let at = 1; at < 6; at += 1) path.lineTo(corners[at][0], corners[at][1]);
    path.closePath();
  } else {
    path.moveTo(x + reach, y);
    path.arc(x, y, reach, 0, Math.PI * 2);
  }
}

type Stroke = { path: Path2D; wide: number; tone: number };

function lines(pen: CanvasRenderingContext2D, paint: Paint, view: View) {
  const { width, height, camera, items, links, off, bright, lit, litLinks, dim } = view;
  const inward = stepsIn(camera.zoom, view.whole);
  // The look of a line is worked out once for each of a few weights, not once a line.
  const looks = Array.from({ length: 9 }, (_, at) => lineLook(at / 8, inward));
  const plain = new Map<number, Stroke>();
  const steps: (Path2D | null)[] = [null, null, null, null];
  for (let at = 0; at < links.from.length; at += 1) {
    const [a, b] = [links.from[at], links.to[at]];
    if (off[a] || off[b]) continue;
    const [ax, ay] = [items[a].x * camera.zoom + camera.x, items[a].y * camera.zoom + camera.y];
    const [bx, by] = [items[b].x * camera.zoom + camera.x, items[b].y * camera.zoom + camera.y];
    if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > width || Math.max(ay, by) < 0 || Math.min(ay, by) > height) continue;
    const step = litLinks ? litLinks[at] : 0;
    if (step) {
      (steps[step] ??= new Path2D()).moveTo(ax, ay);
      steps[step]!.lineTo(bx, by);
    }
    const look = looks[Math.round(links.weight[at] * 8)];
    let tone = look.tone;
    // What is pointed at or picked keeps its own lines at any zoom; the rest fade under it.
    if (lit) tone *= 1 - (step ? 1 : 1 - faded) * dim;
    else if (bright && !(bright[a] && bright[b])) tone *= faded;
    const level = Math.round(tone * 24);
    if (!level) continue;
    const key = Math.round(look.wide * 8) * 32 + level;
    let stroke = plain.get(key);
    if (!stroke) plain.set(key, (stroke = { path: new Path2D(), wide: look.wide, tone: level / 24 }));
    stroke.path.moveTo(ax, ay);
    stroke.path.lineTo(bx, by);
  }
  pen.lineCap = "round";
  pen.strokeStyle = paint.line;
  // The light ones first, so a clear line is never under a faint one.
  for (const { path, wide, tone } of [...plain.values()].sort((one, other) => one.tone - other.tone)) {
    pen.globalAlpha = tone;
    pen.lineWidth = wide * view.lineWidth;
    pen.stroke(path);
  }
  // The lit ones over them: the first step in the accent, the further ones in ink and lighter.
  for (let step = 3; step >= 1; step -= 1) {
    const path = steps[step];
    if (!path) continue;
    pen.globalAlpha = lineTone[step] * dim;
    pen.strokeStyle = step === 1 ? paint.accent : paint.ink;
    pen.lineWidth = (step === 1 ? 1.5 : 1.1) * view.lineWidth;
    pen.stroke(path);
  }
  // The path walked, over the other lines and under the nodes: one heavier line from item to item.
  if (view.trail.length > 1) {
    pen.beginPath();
    view.trail.forEach((item, at) => pen[at ? "lineTo" : "moveTo"](item.x * camera.zoom + camera.x, item.y * camera.zoom + camera.y));
    pen.globalAlpha = 1;
    pen.strokeStyle = paint.accent;
    pen.lineWidth = 2.75;
    pen.lineJoin = "round";
    pen.stroke();
  }
}

function ring(pen: CanvasRenderingContext2D, view: View, item: PlacedItem, room: number, wide: number, colour: string) {
  const path = new Path2D();
  outline(path, item.shape, item.x * view.camera.zoom + view.camera.x, item.y * view.camera.zoom + view.camera.y, reachOf(item, view.camera.zoom, view.nodeSize) + room);
  pen.globalAlpha = 1;
  pen.strokeStyle = colour;
  pen.lineWidth = wide;
  pen.lineJoin = "round";
  pen.stroke(path);
}

function nodes(pen: CanvasRenderingContext2D, paint: Paint, view: View) {
  const { width, height, camera, items, off, bright, lit, dim } = view;
  // One path for each colour at each strength; what has faded is drawn first, under what has not.
  const fills = new Map<number, { path: Path2D; layer: Layer; tone: number }>();
  const under = new Path2D();
  let anyUnder = false;
  for (const item of items) {
    if (off[item.index]) continue;
    const reach = reachOf(item, camera.zoom, view.nodeSize);
    const [x, y] = [item.x * camera.zoom + camera.x, item.y * camera.zoom + camera.y];
    if (x < -reach || x > width + reach || y < -reach || y > height + reach) continue;
    let tone = 1;
    if (lit) tone = 1 - (1 - (lit[item.index] ? stepTone[lit[item.index]] : faded)) * dim;
    else if (bright && !bright[item.index]) tone = faded;
    const level = Math.round(tone * 12);
    const layer = layerOf(item);
    const key = layers.indexOf(layer) * 16 + level;
    let fill = fills.get(key);
    if (!fill) fills.set(key, (fill = { path: new Path2D(), layer, tone: level / 12 }));
    outline(fill.path, item.shape, x, y, reach);
    if (level < 12) {
      // The ground first, so no line shows through a faded node.
      outline(under, item.shape, x, y, reach);
      anyUnder = true;
    }
  }
  if (anyUnder) {
    pen.globalAlpha = 1;
    pen.fillStyle = paint.board;
    pen.fill(under);
  }
  for (const { path, layer, tone } of [...fills.values()].sort((one, other) => one.tone - other.tone)) {
    pen.globalAlpha = tone;
    pen.fillStyle = paint.fill[layer];
    pen.fill(path);
  }
  // Two steps off and reached through two or more of the picked item's links: a thin ring. The picked item and the one pointed at: a heavier one.
  if (view.shared && lit) {
    for (const item of items) if (view.shared[item.index] && !off[item.index] && dim > 0.5) ring(pen, view, item, 2.5, 1.25, paint.accent);
  }
  if (view.hovered && view.hovered !== view.picked && !off[view.hovered.index]) ring(pen, view, view.hovered, 2.5, 1.5, paint.accent);
  if (view.picked) ring(pen, view, view.picked, 3, 2, paint.accent);
}

export function draw(pen: CanvasRenderingContext2D, paint: Paint, view: View) {
  const { width, height, ratio, camera } = view;
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.globalAlpha = 1;
  pen.fillStyle = paint.board;
  pen.fillRect(0, 0, width, height);

  lines(pen, paint, view);
  nodes(pen, paint, view);

  pen.textAlign = "center";
  pen.textBaseline = "top";
  pen.lineJoin = "round";
  pen.lineWidth = 3;
  pen.strokeStyle = paint.board;
  for (const strong of [false, true]) {
    pen.font = `${strong ? 500 : 400} ${titleSize}px ${paint.family}`;
    pen.fillStyle = strong ? paint.text : paint.muted;
    for (const title of view.titles) {
      if (title.strong !== strong || title.alpha <= 0.01) continue;
      const x = title.item.x * camera.zoom + camera.x;
      const top = title.item.y * camera.zoom + camera.y + reachOf(title.item, camera.zoom, view.nodeSize) + 4;
      if (x < -80 || x > width + 80 || top < -30 || top > height) continue;
      // A thin halo of the ground, so a title reads where a line or a small dot runs behind it.
      pen.globalAlpha = title.alpha * 0.85;
      title.words.lines.forEach((line, at) => pen.strokeText(line, x, top + at * titleLeading));
      pen.globalAlpha = title.alpha;
      title.words.lines.forEach((line, at) => pen.fillText(line, x, top + at * titleLeading));
    }
  }
  pen.globalAlpha = 1;
}
