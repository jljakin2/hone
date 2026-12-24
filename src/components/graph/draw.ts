import { type Layer, layerLabels, layerOf, layers, type PlacedItem } from "@/lib/graph/graph";
import { alone, type Cluster, type Level, type Rank, sizeOf, strengthOf } from "@/lib/graph/levels";
import { type Name, nameLeading, nameSize } from "@/lib/graph/names";

import { fillToken, glyphs, hexagon, squareHalf } from "./shapes";

// The graph is drawn on one canvas, in the manner of the owner's picture: flat
// pastel blocks, one thin charcoal line round each and between them, nothing
// else. What is drawn depends on the zoom, as on a map: from far off only the
// landmarks and the blocks between them, then the heavy lines between places, then the lines inside them, and
// closest every line. Only what is in view is drawn, so 700 items cost what
// the screen holds.

export type Paint = {
  board: string;
  line: string;
  ink: string;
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
    text: token("--foreground"),
    muted: token("--muted-foreground"),
    fill: Object.fromEntries(layers.map((layer) => [layer, token(fillToken[layer])])) as Record<Layer, string>,
    family: style.fontFamily,
  };
}

export type DrawnName = Name & { alpha: number };

export type View = {
  width: number;
  height: number;
  /** Device pixels to a CSS pixel. */
  ratio: number;
  camera: { x: number; y: number; zoom: number };
  /** The zoom that shows the whole graph, where no line is drawn. */
  whole: number;
  /** Where a panel floats over the graph: no title is drawn under one. */
  covers: Box[];
  level: Level;
  /** The level being left or joined while clusters split or merge; `split` runs from 0, all merged, to 1. */
  coarse: Level | null;
  split: number;
  /** The reach of one item when sizes are by count; 0 when they are by links. */
  mass: number;
  /** By item number: what the item pointed at or picked lights up, as how many steps of links off it is, the item itself counting as one step. Zero is unlit; null when nothing is lit. */
  lit: Uint8Array | null;
  /** The lines kept under `lit`, for a level: keys of `a * clusters + b`, each with the step it is. */
  litLines: (level: Level) => Map<number, number>;
  /** By item number: two steps from what is picked and reached through this many of what it is linked to. */
  shared: Uint8Array | null;
  /** The path walked from item to item, the first walked first. */
  trail: PlacedItem[];
  /** How far the rest has faded, from 0 to 1. */
  dim: number;
  /** By item number: what a tag or a filter keeps at full strength. Null when neither is on. */
  bright: Uint8Array | null;
  picked: PlacedItem | null;
  hovered: Cluster | null;
  names: DrawnName[];
  caption: { x: number; y: number; text: string } | null;
};

type Box = [left: number, top: number, right: number, bottom: number];

const faded = 0.14;
/** How strongly what is lit is drawn, by its step: the first full, the second lighter, the third lighter still. */
const stepTone = [1, 1, 0.58, 0.36];
const glyphPaths = new Map<string, Path2D>();

type Mark = {
  cluster: Cluster;
  x: number;
  y: number;
  size: number;
  alpha: number;
  strong: boolean;
  /** Under a light: the nearest step of what it holds, or 0 for none. */
  step: number;
  count: number;
};

function marksOf(view: View, level: Level, other: Level | null, fine: boolean): Mark[] {
  const { camera, lit, bright, split } = view;
  return level.clusters.map((cluster) => {
    let [x, y, alpha] = [cluster.x, cluster.y, 1];
    if (other) {
      const twin = other.clusters[other.of[cluster.lead.index]];
      const same = twin && twin.items.length === cluster.items.length;
      // A cluster that neither splits nor merges is drawn once, with the closer level.
      if (!fine) alpha = same ? 0 : (1 - split) ** 2;
      else if (!same && twin) [x, y, alpha] = [twin.x + (cluster.x - twin.x) * split, twin.y + (cluster.y - twin.y) * split, 1 - (1 - split) ** 2];
    }
    let count = cluster.items.length;
    let [strong, step] = [true, 0];
    if (lit) {
      for (const item of cluster.items) if (lit[item.index] && (!step || lit[item.index] < step)) step = lit[item.index];
      strong = step > 0;
    } else if (bright) {
      count = cluster.items.reduce((sum, item) => sum + bright[item.index], 0);
      strong = count > 0;
    }
    return {
      cluster,
      x: x * camera.zoom + camera.x,
      y: y * camera.zoom + camera.y,
      size: sizeOf(cluster, camera.zoom, view.mass),
      alpha,
      strong,
      step,
      count,
    };
  });
}

function outline(pen: CanvasRenderingContext2D, { cluster, x, y, size }: Mark) {
  pen.beginPath();
  const shape = cluster.items.length === 1 || cluster.row ? cluster.lead.shape : "primitive";
  if (shape === "source") {
    const half = size * squareHalf;
    pen.roundRect(x - half, y - half, half * 2, half * 2, half * 0.36);
  } else if (shape === "essay") {
    const corners = hexagon(x, y, size);
    const round = size * 0.16;
    pen.moveTo((corners[5][0] + corners[0][0]) / 2, (corners[5][1] + corners[0][1]) / 2);
    corners.forEach(([cx, cy], at) => {
      const [nx, ny] = corners[(at + 1) % 6];
      pen.arcTo(cx, cy, (cx + nx) / 2, (cy + ny) / 2, round);
    });
    pen.closePath();
  } else pen.arc(x, y, size, 0, Math.PI * 2);
}

/** The sort a cluster holds most of, which is its colour. A tag or a filter counts only what it keeps. */
function mostOf(cluster: Cluster, bright: Uint8Array | null): Layer {
  let mix = cluster.mix;
  if (bright) {
    const counts = new Map<Layer, number>();
    for (const item of cluster.items) if (bright[item.index]) counts.set(layerOf(item), (counts.get(layerOf(item)) ?? 0) + 1);
    if (counts.size) mix = [...counts];
  }
  const counts = new Map(mix);
  return layers.reduce((best, layer) => ((counts.get(layer) ?? 0) > (counts.get(best) ?? 0) ? layer : best));
}

/** A line's width on screen and how dark it is, by its rank. Neither changes with the zoom's scale: a road is not drawn wider for being looked at closely. */
function penOf(rank: Rank, count: number, zoom: number, long: number): { wide: number; tone: number } {
  if (rank === "highway") {
    const traffic = Math.min(1, Math.log2(count) / 4);
    return { wide: 2 + 3.5 * traffic, tone: 0.38 + 0.3 * traffic };
  }
  // Close in the lines are the point and are drawn at full strength; further out a long one is lighter than a short one.
  const close = Math.min(1, Math.max(0, (zoom - 0.6) / (alone - 0.6)));
  const far = Math.min(1, Math.max(0, (long - 110) / 230)) * (1 - close);
  if (rank === "street") return { wide: 1.5, tone: (0.62 + 0.38 * close) * (1 - far) };
  return { wide: 1, tone: 0.78 * (1 - far) };
}

function linesOf(pen: CanvasRenderingContext2D, paint: Paint, view: View, level: Level, marks: Mark[], alpha: number) {
  if (alpha <= 0.01) return;
  const { width, height, camera, lit, bright, dim } = view;
  const kept = lit ? view.litLines(level) : null;
  const shown = {
    highway: strengthOf("highway", camera.zoom, view.whole),
    street: strengthOf("street", camera.zoom, view.whole),
    alley: strengthOf("alley", camera.zoom, view.whole),
  };
  // One path for each width and strength of line, so a thousand lines are a few strokes.
  const paths = new Map<number, { path: Path2D; wide: number; tone: number }>();
  /** How far inside the screen a mark is: below zero, that far outside it. */
  const inside = (mark: Mark) => Math.min(mark.x, width - mark.x, mark.y, height - mark.y);
  for (const { a, b, count, rank } of level.lines) {
    const [from, to] = [marks[a], marks[b]];
    if (!from.alpha || !to.alpha) continue;
    if (Math.max(from.x, to.x) < 0 || Math.min(from.x, to.x) > width || Math.max(from.y, to.y) < 0 || Math.min(from.y, to.y) > height) continue;
    let { wide, tone } = penOf(rank, count, camera.zoom, Math.hypot(to.x - from.x, to.y - from.y));
    tone *= shown[rank];
    // A street or an alley that leaves the screen is lighter the further off its other end is: where it goes cannot be read here.
    if (rank !== "highway") tone *= Math.min(1, Math.max(0.3, 1 + Math.min(inside(from), inside(to)) / 90));
    // What is pointed at or picked shows every line of its own at any zoom; the rest fade under it.
    const step = kept?.get(a * level.clusters.length + b);
    if (step) [wide, tone] = [wide + (step === 1 ? 0.5 : 0), tone + (stepTone[step] * (step === 1 ? 1 : 0.8) - tone) * dim];
    else if (kept) tone *= 1 - (1 - faded * 0.6) * dim;
    else if (bright && !(from.strong && to.strong)) tone *= faded * 0.6;
    tone = Math.round(tone * 20);
    if (!tone) continue;
    const key = Math.round(wide * 4) * 32 + tone;
    let entry = paths.get(key);
    if (!entry) paths.set(key, (entry = { path: new Path2D(), wide, tone: tone / 20 }));
    entry.path.moveTo(from.x, from.y);
    entry.path.lineTo(to.x, to.y);
  }
  pen.strokeStyle = paint.line;
  pen.lineCap = "round";
  // The light ones first, so a full line is never under a faded one.
  for (const { path, wide, tone } of [...paths.values()].sort((one, other) => one.tone - other.tone)) {
    pen.globalAlpha = alpha * tone;
    pen.lineWidth = wide;
    pen.stroke(path);
  }
}

function nodesOf(pen: CanvasRenderingContext2D, paint: Paint, view: View, level: Level, marks: Mark[]) {
  const { width, height, lit, bright, dim, picked, hovered } = view;
  const pickedAt = picked ? level.of[picked.index] : -1;
  // What has faded goes under what has not, and a block under a landmark.
  const order = marks.map((_, at) => at).sort((a, b) => Number(marks[a].strong) - Number(marks[b].strong) || Number(marks[a].cluster.landmark ?? false) - Number(marks[b].cluster.landmark ?? false));
  for (const at of order) {
    const mark = marks[at];
    const { cluster, x, y, size, alpha, strong } = mark;
    if (alpha <= 0.01 || x < -size - 4 || x > width + size + 4 || y < -size - 4 || y > height + size + 4) continue;
    const strength = lit ? 1 - (1 - (strong ? stepTone[mark.step] : faded)) * dim : strong ? 1 : faded;
    // Two steps off and reached through two or more of what the picked item is linked to: a heavier line round it.
    const marked = view.shared && cluster.items.length === 1 && view.shared[cluster.lead.index] > 0;
    outline(pen, mark);
    if (strength < 1 || alpha < 1) {
      // The ground first, so no line shows through a faded block.
      pen.globalAlpha = alpha * alpha;
      pen.fillStyle = paint.board;
      pen.fill();
    }
    pen.globalAlpha = alpha * strength;
    pen.fillStyle = paint.fill[cluster.items.length === 1 || cluster.row ? layerOf(cluster.lead) : mostOf(cluster, lit ? null : bright)];
    pen.fill();
    pen.strokeStyle = paint.line;
    pen.lineWidth = at === pickedAt ? 3 : marked ? 2.75 : cluster === hovered ? 2.25 : size < 6 ? 1 : 1.5;
    if (marked) pen.globalAlpha = alpha;
    pen.stroke();
    pen.globalAlpha = alpha * strength;

    if (cluster.row) {
      // The sort and its count beside the mark, as a key gives them.
      const sort = layerLabels[layerOf(cluster.lead)];
      pen.font = `500 ${nameSize}px ${paint.family}`;
      pen.textAlign = "left";
      pen.textBaseline = "middle";
      pen.fillStyle = paint.text;
      pen.fillText(sort, x + size + 8, y + 0.5);
      pen.fillStyle = paint.muted;
      pen.fillText(String(mark.count), x + size + 14 + pen.measureText(sort).width, y + 0.5);
    } else if (cluster.items.length > 1) {
      // A cluster with nothing left at full strength has no count to give, and one drawn very small no room for it.
      if (!mark.count || size < 9) continue;
      pen.fillStyle = paint.ink;
      pen.font = `600 ${size < 17 ? 11 : size < 24 ? 12 : 13}px ${paint.family}`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(String(mark.count), x, y + 0.5);
    } else if (cluster.lead.shape === "source" && size >= 11) {
      const type = cluster.lead.sourceType ?? "book";
      let glyph = glyphPaths.get(type);
      if (!glyph) glyphPaths.set(type, (glyph = new Path2D(glyphs[type])));
      const scale = (size * 1.02) / 24;
      pen.save();
      pen.translate(x - 12 * scale, y - 12 * scale);
      pen.scale(scale, scale);
      pen.strokeStyle = paint.ink;
      pen.lineWidth = Math.min(1.75, 1.5 / scale);
      pen.lineJoin = "round";
      pen.stroke(glyph);
      pen.restore();
    }
  }
}

export function draw(pen: CanvasRenderingContext2D, paint: Paint, view: View) {
  const { width, height, ratio, camera, level, coarse, split } = view;
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.globalAlpha = 1;
  pen.fillStyle = paint.board;
  pen.fillRect(0, 0, width, height);

  const marks = marksOf(view, level, coarse, true);
  const merged = coarse ? marksOf(view, coarse, level, false) : null;
  if (coarse && merged) linesOf(pen, paint, view, coarse, merged, (1 - split) ** 2);
  linesOf(pen, paint, view, level, marks, coarse ? 1 - (1 - split) ** 2 : 1);
  // The path walked, over the other lines and under the nodes: one heavier line from item to item.
  if (view.trail.length > 1) {
    pen.beginPath();
    view.trail.forEach((item, at) => {
      const mark = marks[level.of[item.index]];
      if (mark) pen[at ? "lineTo" : "moveTo"](mark.x, mark.y);
    });
    pen.globalAlpha = 1;
    pen.strokeStyle = paint.ink;
    pen.lineWidth = 4;
    pen.lineCap = pen.lineJoin = "round";
    pen.stroke();
  }
  if (coarse && merged) nodesOf(pen, paint, view, coarse, merged);
  nodesOf(pen, paint, view, level, marks);

  pen.textAlign = "center";
  pen.textBaseline = "top";
  pen.lineJoin = "round";
  pen.font = `500 ${nameSize}px ${paint.family}`;
  for (const { x, y, drop, shift, words, crossed, alpha } of view.names) {
    const [middle, top] = [x * camera.zoom + camera.x, y * camera.zoom + camera.y + drop];
    if (middle < 0 || middle > width || top < -40 || top > height + 10) continue;
    // A title is never cut by the edge of the screen: it moves in a little under its node, or is left out.
    const half = words.width / 2 + 4;
    const left = Math.min(width - half, Math.max(half, middle + shift));
    if (Math.abs(left - middle - shift) > (shift ? 0.5 : half - 8)) continue;
    const box: Box = [left - half, top - 2, left + half, top + words.lines.length * nameLeading + 2];
    if (view.covers.some((cover) => box[0] < cover[2] && cover[0] < box[2] && box[1] < cover[3] && cover[1] < box[3])) continue;
    pen.globalAlpha = alpha;
    // A title with no place clear of the lines breaks them: a plate of the ground under it.
    if (crossed) {
      pen.fillStyle = paint.board;
      pen.beginPath();
      pen.roundRect(left - words.width / 2 - 4, top - 3, words.width + 8, words.lines.length * nameLeading + 3, 4);
      pen.fill();
    }
    // A halo of the ground behind the words, as a map sets a place name over its roads.
    pen.strokeStyle = paint.board;
    pen.lineWidth = 4;
    words.lines.forEach((line, at) => pen.strokeText(line, left, top + at * nameLeading));
    pen.fillStyle = paint.text;
    words.lines.forEach((line, at) => pen.fillText(line, left, top + at * nameLeading));
  }
  if (view.caption) {
    pen.globalAlpha = 1;
    pen.textAlign = "left";
    pen.textBaseline = "alphabetic";
    pen.fillStyle = paint.muted;
    const wide = pen.measureText(view.caption.text).width + 8;
    pen.fillText(view.caption.text, Math.min(width - wide, Math.max(8, view.caption.x * camera.zoom + camera.x)), view.caption.y * camera.zoom + camera.y - 10);
  }
  pen.globalAlpha = 1;
}
