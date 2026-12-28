import { type Layer, layerOf, layers, type PlacedItem } from "@/lib/graph/graph";
import { type Side, titleAir, titleLeading, titleSize, type Words } from "@/lib/graph/titles";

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
  /** A layer's colour at each strength, already laid on the ground's, so a faded node is painted once and not twice. */
  toned: Map<string, string>;
};

/** A layer's colour at some twelfths of its strength, over the ground. */
function tonedFill(paint: Paint, layer: Layer, level: number): string {
  if (level >= 12) return paint.fill[layer];
  const key = `${layer}:${level}`;
  let colour = paint.toned.get(key);
  if (!colour) {
    const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
    pen.fillStyle = paint.board;
    pen.fillRect(0, 0, 1, 1);
    pen.globalAlpha = level / 12;
    pen.fillStyle = paint.fill[layer];
    pen.fillRect(0, 0, 1, 1);
    const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
    paint.toned.set(key, (colour = `rgb(${red} ${green} ${blue})`));
  }
  return colour;
}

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
    toned: new Map(),
  };
}

export type Camera = { x: number; y: number; zoom: number };

/** A title on the graph: `dx` and `dy` are where the middle of its top edge is from the middle of its node. */
export type DrawnTitle = {
  item: PlacedItem;
  words: Words;
  /** How far it has come in since it was given its place, from 0 to 1: a short fade as it appears, and full at rest. */
  alpha: number;
  on: boolean;
  strong: boolean;
  side: Side;
  /** Set over the dots under it, where there was no free place for it. */
  raised: boolean;
  dx: number;
  dy: number;
};

/** Every link once: its two ends by item number, and how well linked the two are, from 0 to 1. */
export type Links = { from: Uint32Array; to: Uint32Array; weight: Float32Array };

/** The handle a link is drawn from: a small ring beside the node pointed at or picked, `turn` round from its right. */
export type Handle = { item: PlacedItem; turn: number };
export const handleSize = 8;
/** How far from the edge of its node the middle of the handle is. */
export const handleAway = 14;

/** A link being drawn, from a node to a point of the screen, or to the node there that will take it. */
export type Drawing = { from: PlacedItem; to: PlacedItem | null; at: { x: number; y: number } | null };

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
  /** The node under the writer's finger, which shows it has been taken hold of. */
  held: PlacedItem | null;
  /** How far what a tag or a filter fades has faded, from 0 to 1: it comes back while a link is drawn. */
  hush: number;
  handle: Handle | null;
  drawing: Drawing | null;
  /** The two ends of the line whose menu is open. */
  marked: readonly [PlacedItem, PlacedItem] | null;
  titles: DrawnTitle[];
  /** The writer's own settings: how large the nodes and how thick the lines, where 1 is the usual. */
  nodeSize: number;
  lineWidth: number;
};

const faded = 0.16;
/** How strongly what is lit is drawn, by its step: the nearest full, each step on lighter. */
const stepTone = [1, 1, 0.72, 0.46];
const lineTone = [0, 0.95, 0.6, 0.34];

/** Eases a share from 0 to 1, held within them. */
export const smooth = (value: number) => {
  const held = Math.min(1, Math.max(0, value));
  return held * held * (3 - 2 * held);
};

/**
 * How far a node reaches on the screen. It grows with the zoom, more slowly
 * than the room between nodes does, but enough that the middle of the zoom is
 * never a scatter of specks: from far off a dot is still a dot, and at the
 * closest a node is three times its size.
 */
export const reachOf = (item: PlacedItem, zoom: number, nodeSize: number) => Math.max(1.6, item.r * nodeSize * zoom ** (zoom < 1 ? 0.62 : 0.45));

/** How much larger than their least titles are set. They grow with the zoom, as Obsidian's do: 12px with the graph at its own size, 16px at the closest. */
export const titleScaleOf = (zoom: number) => Math.max(1, 1 + (16 / titleSize - 1) * (Math.log(zoom) / Math.log(12)));

/** How far a plain title has gone from grey to the full colour of words: grey until the graph is close, full at the closest levels. */
export const titleToneOf = (zoom: number) => smooth(Math.log2(zoom / 2) / 1.5);

/** How far in the graph is, in doublings of the zoom that shows all of it. */
export const stepsIn = (zoom: number, whole: number) => Math.log2(zoom / whole);

/**
 * A line's darkness and width by how well linked its ends are and how far in
 * the graph is from the zoom it opens at. Further out than that there is
 * none, only the dots. As it opens, the lines between well linked items,
 * clear enough that where the notes gather can be seen. Under a doubling in,
 * all of them, each as heavy as its ends are linked. Closest, every one is
 * clear. One smooth function, no steps.
 */
export function lineLook(weight: number, inward: number): { tone: number; wide: number } {
  const shown = smooth((inward + 0.3) / 0.3) * smooth((inward - (0.45 - 1.3 * weight)) / 0.3);
  if (!shown) return { tone: 0, wide: 0 };
  const close = smooth((inward - 1.6) / 0.9);
  const tone = 0.34 + 0.36 * weight;
  const wide = 0.8 + 0.6 * weight;
  return { tone: shown * (tone + (0.66 - tone) * close), wide: wide + (1.1 - wide) * close };
}

const placeOn = (camera: Camera, { x, y }: PlacedItem) => ({ x: x * camera.zoom + camera.x, y: y * camera.zoom + camera.y });

/** Where on the screen the middle of a handle is. */
export function handleAt({ item, turn }: Handle, camera: Camera, nodeSize: number) {
  const { x, y } = placeOn(camera, item);
  const away = reachOf(item, camera.zoom, nodeSize) + handleAway;
  return { x: x + away * Math.cos(turn), y: y + away * Math.sin(turn) };
}

/** A small plus in a ring. */
function drawHandle(pen: CanvasRenderingContext2D, paint: Paint, view: View, handle: Handle) {
  const { x, y } = handleAt(handle, view.camera, view.nodeSize);
  pen.globalAlpha = 1;
  pen.beginPath();
  pen.arc(x, y, handleSize, 0, Math.PI * 2);
  pen.fillStyle = paint.board;
  pen.fill();
  pen.strokeStyle = paint.accent;
  pen.lineWidth = 1.5;
  pen.moveTo(x - 3.5, y);
  pen.lineTo(x + 3.5, y);
  pen.moveTo(x, y - 3.5);
  pen.lineTo(x, y + 3.5);
  pen.stroke();
}

function outline(path: CanvasPath, shape: PlacedItem["shape"], x: number, y: number, reach: number) {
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

// Each line and each node is its own small stroke or fill. One long path of
// them all, which reads as less work, is several times slower to paint: its
// bounds are the whole screen, and the painter walks all of it for every edge.
type Stroke = { ends: number[]; wide: number; tone: number };

function strokeEach(pen: CanvasRenderingContext2D, ends: number[]) {
  if (pen.lineWidth < 1) {
    // Hairlines are the one case where a single path is the quicker.
    pen.beginPath();
    for (let at = 0; at < ends.length; at += 4) {
      pen.moveTo(ends[at], ends[at + 1]);
      pen.lineTo(ends[at + 2], ends[at + 3]);
    }
    return pen.stroke();
  }
  for (let at = 0; at < ends.length; at += 4) {
    pen.beginPath();
    pen.moveTo(ends[at], ends[at + 1]);
    pen.lineTo(ends[at + 2], ends[at + 3]);
    pen.stroke();
  }
}

function lines(pen: CanvasRenderingContext2D, paint: Paint, view: View) {
  const { width, height, camera, items, links, off, bright, lit, litLinks, dim } = view;
  const inward = stepsIn(camera.zoom, view.whole);
  const hushed = 1 - (1 - faded) * view.hush;
  // The look of a line is worked out once for each of a few weights, not once a line.
  const looks = Array.from({ length: 9 }, (_, at) => lineLook(at / 8, inward));
  const plain = new Map<number, Stroke>();
  const steps: (number[] | null)[] = [null, null, null, null];
  for (let at = 0; at < links.from.length; at += 1) {
    const [a, b] = [links.from[at], links.to[at]];
    if (off[a] || off[b]) continue;
    const [ax, ay] = [items[a].x * camera.zoom + camera.x, items[a].y * camera.zoom + camera.y];
    const [bx, by] = [items[b].x * camera.zoom + camera.x, items[b].y * camera.zoom + camera.y];
    if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > width || Math.max(ay, by) < 0 || Math.min(ay, by) > height) continue;
    const step = litLinks ? litLinks[at] : 0;
    if (step) (steps[step] ??= []).push(ax, ay, bx, by);
    const look = looks[Math.round(links.weight[at] * 8)];
    let tone = look.tone;
    // What is pointed at or picked keeps its own lines at any zoom; the rest fade under it.
    if (lit) tone *= 1 - (step ? 1 : 1 - faded) * dim;
    else if (bright && !(bright[a] && bright[b])) tone *= hushed;
    const level = Math.round(tone * 24);
    if (!level) continue;
    const key = Math.round(look.wide * 8) * 32 + level;
    let stroke = plain.get(key);
    if (!stroke) plain.set(key, (stroke = { ends: [], wide: look.wide, tone: level / 24 }));
    stroke.ends.push(ax, ay, bx, by);
  }
  // Every line ends under a node, so its ends need no rounding.
  pen.lineCap = "butt";
  pen.strokeStyle = paint.line;
  // The light ones first, so a clear line is never under a faint one.
  for (const { ends, wide, tone } of [...plain.values()].sort((one, other) => one.tone - other.tone)) {
    pen.globalAlpha = tone;
    pen.lineWidth = wide * view.lineWidth;
    strokeEach(pen, ends);
  }
  // The lit ones over them: the first step in the accent, the further ones in ink and lighter.
  for (let step = 3; step >= 1; step -= 1) {
    const ends = steps[step];
    if (!ends) continue;
    pen.globalAlpha = lineTone[step] * dim;
    pen.strokeStyle = step === 1 ? paint.accent : paint.ink;
    pen.lineWidth = (step === 1 ? 1.5 : 1.1) * view.lineWidth;
    strokeEach(pen, ends);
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
  if (view.marked) {
    const [from, to] = view.marked.map((item) => placeOn(camera, item));
    pen.globalAlpha = 1;
    pen.strokeStyle = paint.accent;
    pen.lineWidth = 2.75;
    strokeEach(pen, [from.x, from.y, to.x, to.y]);
  }
  // The link being drawn: dashed after the pointer, and one whole line once it is on a node that will take it.
  const end = view.drawing && (view.drawing.to ? placeOn(camera, view.drawing.to) : view.drawing.at);
  if (view.drawing && end) {
    const from = placeOn(camera, view.drawing.from);
    pen.globalAlpha = 1;
    pen.strokeStyle = paint.accent;
    pen.lineWidth = 2;
    if (!view.drawing.to) pen.setLineDash([6, 5]);
    strokeEach(pen, [from.x, from.y, end.x, end.y]);
    pen.setLineDash([]);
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
  // What has faded is drawn first, under what has not, in its colour as it is over the ground, so no line shows through it.
  const shown: { item: PlacedItem; x: number; y: number; reach: number; level: number }[] = [];
  for (const item of items) {
    if (off[item.index]) continue;
    const reach = reachOf(item, camera.zoom, view.nodeSize);
    const [x, y] = [item.x * camera.zoom + camera.x, item.y * camera.zoom + camera.y];
    if (x < -reach || x > width + reach || y < -reach || y > height + reach) continue;
    let tone = 1;
    if (lit) tone = 1 - (1 - (lit[item.index] ? stepTone[lit[item.index]] : faded)) * dim;
    else if (bright && !bright[item.index]) tone = 1 - (1 - faded) * view.hush;
    shown.push({ item, x, y, reach, level: Math.round(tone * 12) });
  }
  if (lit || bright) shown.sort((one, other) => one.level - other.level);
  pen.globalAlpha = 1;
  for (const one of shown) {
    pen.fillStyle = tonedFill(paint, layerOf(one.item), one.level);
    pen.beginPath();
    outline(pen, one.item.shape, one.x, one.y, one.reach);
    pen.fill();
  }
  // Two steps off and reached through two or more of the picked item's links: a thin ring. The picked item and the one pointed at: a heavier one.
  if (view.shared && lit) {
    for (const item of items) if (view.shared[item.index] && !off[item.index] && dim > 0.5) ring(pen, view, item, 2.5, 1.25, paint.accent);
  }
  // A node taken hold of, and one that will take the link being drawn, stand in a soft disc.
  const taken = view.held ?? view.drawing?.to;
  if (taken) {
    const halo = new Path2D();
    const { x, y } = placeOn(camera, taken);
    halo.arc(x, y, reachOf(taken, camera.zoom, view.nodeSize) + 12, 0, Math.PI * 2);
    pen.globalAlpha = 0.16;
    pen.fillStyle = paint.accent;
    pen.fill(halo);
  }
  if (view.hovered && view.hovered !== view.picked && !off[view.hovered.index]) ring(pen, view, view.hovered, 2.5, 1.5, paint.accent);
  if (view.picked) ring(pen, view, view.picked, 3, 2, paint.accent);
  if (view.drawing) for (const end of [view.drawing.from, view.drawing.to]) if (end && end !== view.picked) ring(pen, view, end, 3, 2, paint.accent);
}

export function draw(pen: CanvasRenderingContext2D, paint: Paint, view: View) {
  const { width, height, ratio, camera } = view;
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.globalAlpha = 1;
  pen.fillStyle = paint.board;
  pen.fillRect(0, 0, width, height);

  lines(pen, paint, view);
  const scale = titleScaleOf(camera.zoom);
  // Each title stands on a piece of the ground its own size, over the lines and under the nodes, so no line runs through it or between its words.
  // A title with no free place, which is raised, has its ground over the dots as well.
  const grounds = (raised: boolean) => {
    pen.fillStyle = paint.board;
    for (const title of view.titles) {
      if (title.alpha <= 0.01 || title.raised !== raised) continue;
      const [wide, tall] = [title.words.width * scale + 2 * titleAir.x, title.words.lines.length * titleLeading * scale + 2 * titleAir.y];
      pen.globalAlpha = title.alpha;
      pen.beginPath();
      pen.roundRect(title.item.x * camera.zoom + camera.x + title.dx - wide / 2, title.item.y * camera.zoom + camera.y + title.dy - titleAir.y, wide, tall, 4);
      pen.fill();
    }
  };
  grounds(false);
  nodes(pen, paint, view);
  grounds(true);

  pen.textAlign = "center";
  pen.textBaseline = "top";
  const tone = titleToneOf(camera.zoom);
  for (const strong of [false, true]) {
    pen.font = `${strong ? 600 : 500} ${titleSize * scale}px ${paint.family}`;
    for (const title of view.titles) {
      if (title.strong !== strong || title.alpha <= 0.01) continue;
      const x = title.item.x * camera.zoom + camera.x + title.dx;
      const top = title.item.y * camera.zoom + camera.y + title.dy;
      const write = (alpha: number) => {
        pen.globalAlpha = alpha;
        title.words.lines.forEach((line, at) => pen.fillText(line, x, top + at * titleLeading * scale));
      };
      pen.fillStyle = strong ? paint.text : paint.muted;
      write(title.alpha);
      // Closer in, a plain title is written over in the full colour, by as much as the graph is close.
      if (!strong && tone > 0) {
        pen.fillStyle = paint.text;
        write(title.alpha * tone);
      }
    }
  }
  if (view.handle) drawHandle(pen, paint, view, view.handle);
  pen.globalAlpha = 1;
}
