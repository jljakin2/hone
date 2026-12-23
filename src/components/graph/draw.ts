import { type Layer, layerOf, layers, type PlacedItem } from "@/lib/graph/graph";
import { type Cluster, type Level, spacing } from "@/lib/graph/levels";
import { type Name, nameLeading, nameSize } from "@/lib/graph/names";

import { fillToken, glyphs, hexagon, squareHalf } from "./shapes";

// The graph is drawn on one canvas, in the manner of the owner's picture: flat
// pastel blocks, one thin charcoal line round each and between them, nothing
// else. Only what is in view is drawn, so 700 items cost what the screen holds.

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

/** How far a mark reaches from its middle on screen, in pixels. */
export function sizeOf(cluster: Cluster, zoom: number): number {
  if (cluster.items.length === 1) return Math.max(cluster.lead.r * zoom, 4.5);
  const size = Math.min(spacing * 0.42, Math.max(13, 9 + 3.4 * Math.sqrt(cluster.items.length)));
  // From very far off the field's blocks draw closer than their counts would have them: they shrink sooner than touch.
  return cluster.room ? Math.min(size, Math.max(5, cluster.room * zoom * 0.46)) : size;
}

export type DrawnName = Name & { alpha: number };

export type View = {
  width: number;
  height: number;
  /** Device pixels to a CSS pixel. */
  ratio: number;
  camera: { x: number; y: number; zoom: number };
  level: Level;
  /** The level being left or joined while clusters split or merge; `split` runs from 0, all merged, to 1. */
  coarse: Level | null;
  split: number;
  /** By item number: what the item pointed at or picked lights up. Null when nothing is. */
  lit: Uint8Array | null;
  /** The lines that stay full under `lit`, for a level: keys of `a * clusters + b`. */
  litLines: (level: Level) => Set<number>;
  /** How far the rest has faded, from 0 to 1. */
  dim: number;
  /** By item number: what a tag or a filter keeps at full strength. Null when neither is on. */
  bright: Uint8Array | null;
  picked: PlacedItem | null;
  hovered: Cluster | null;
  names: DrawnName[];
  caption: { x: number; y: number; text: string } | null;
};

const faded = 0.14;
const glyphPaths = new Map<string, Path2D>();

type Mark = {
  cluster: Cluster;
  x: number;
  y: number;
  size: number;
  alpha: number;
  strong: boolean;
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
    let strong = true;
    if (lit) strong = cluster.items.some((item) => lit[item.index]);
    else if (bright) {
      count = cluster.items.reduce((sum, item) => sum + bright[item.index], 0);
      strong = count > 0;
    }
    return {
      cluster,
      x: x * camera.zoom + camera.x,
      y: y * camera.zoom + camera.y,
      size: sizeOf(cluster, camera.zoom),
      alpha,
      strong,
      count,
    };
  });
}

function outline(pen: CanvasRenderingContext2D, { cluster, x, y, size }: Mark) {
  pen.beginPath();
  const shape = cluster.items.length === 1 ? cluster.lead.shape : "primitive";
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

function fill(pen: CanvasRenderingContext2D, paint: Paint, mark: Mark, bright: Uint8Array | null) {
  const { cluster, x, y, size } = mark;
  if (cluster.items.length === 1) {
    pen.fillStyle = paint.fill[layerOf(cluster.lead)];
    pen.fill();
    return;
  }
  // A pie of what the cluster holds, a slice for each sort, in the order of the layers.
  let mix = cluster.mix;
  if (bright) {
    const counts = new Map<Layer, number>();
    for (const item of cluster.items) if (bright[item.index]) counts.set(layerOf(item), (counts.get(layerOf(item)) ?? 0) + 1);
    if (counts.size) mix = [...counts];
  }
  const whole = mix.reduce((sum, [, count]) => sum + count, 0);
  let from = -Math.PI / 2;
  for (const layer of layers) {
    const count = mix.find(([one]) => one === layer)?.[1];
    if (!count) continue;
    const to = from + (count / whole) * Math.PI * 2;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.arc(x, y, size, from, to);
    pen.closePath();
    pen.fillStyle = paint.fill[layer];
    pen.fill();
    from = to;
  }
  outline(pen, mark);
}

function linesOf(pen: CanvasRenderingContext2D, paint: Paint, view: View, level: Level, marks: Mark[], alpha: number) {
  if (alpha <= 0.01) return;
  const { width, height, lit, bright, dim } = view;
  const kept = lit ? view.litLines(level) : null;
  // One path for each weight and strength of line, so a thousand lines are a few strokes.
  const paths = new Map<string, { path: Path2D; wide: number; strong: boolean }>();
  for (const { a, b, count } of level.lines) {
    const [from, to] = [marks[a], marks[b]];
    if (!from.alpha || !to.alpha) continue;
    if (Math.max(from.x, to.x) < 0 || Math.min(from.x, to.x) > width || Math.max(from.y, to.y) < 0 || Math.min(from.y, to.y) > height) continue;
    const strong = kept ? kept.has(a * level.clusters.length + b) : bright ? from.strong && to.strong : true;
    const wide = count === 1 ? 1.25 : Math.min(3, Math.round((1.25 + 0.5 * Math.log2(count)) * 4) / 4);
    const key = `${wide} ${strong}`;
    let entry = paths.get(key);
    if (!entry)
      paths.set(
        key,
        (entry = {
          path: new Path2D(),
          wide: wide + (kept && strong ? 0.5 : 0),
          strong,
        }),
      );
    entry.path.moveTo(from.x, from.y);
    entry.path.lineTo(to.x, to.y);
  }
  pen.strokeStyle = paint.line;
  pen.lineCap = "round";
  // The weak ones first, so a full line is never under a faded one.
  for (const { path, wide, strong } of [...paths.values()].sort((one, other) => Number(one.strong) - Number(other.strong))) {
    pen.globalAlpha = alpha * (strong ? 1 : 1 - (1 - faded * 0.6) * (lit ? dim : 1));
    pen.lineWidth = wide;
    pen.stroke(path);
  }
}

function nodesOf(pen: CanvasRenderingContext2D, paint: Paint, view: View, level: Level, marks: Mark[]) {
  const { width, height, lit, bright, dim, picked, hovered } = view;
  const pickedAt = picked ? level.of[picked.index] : -1;
  // What has faded goes under what has not.
  const order = marks.map((_, at) => at).sort((a, b) => Number(marks[a].strong) - Number(marks[b].strong));
  for (const at of order) {
    const mark = marks[at];
    const { cluster, x, y, size, alpha, strong } = mark;
    if (alpha <= 0.01 || x < -size - 4 || x > width + size + 4 || y < -size - 4 || y > height + size + 4) continue;
    const strength = strong ? 1 : 1 - (1 - faded) * (lit ? dim : 1);
    outline(pen, mark);
    if (strength < 1 || alpha < 1) {
      // The ground first, so no line shows through a faded block.
      pen.globalAlpha = alpha * alpha;
      pen.fillStyle = paint.board;
      pen.fill();
    }
    pen.globalAlpha = alpha * strength;
    fill(pen, paint, mark, lit ? null : bright);
    pen.strokeStyle = paint.line;
    pen.lineWidth = at === pickedAt ? 3 : cluster === hovered ? 2.25 : size < 6 ? 1 : 1.5;
    pen.stroke();

    if (cluster.items.length > 1) {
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
  if (coarse && merged) nodesOf(pen, paint, view, coarse, merged);
  nodesOf(pen, paint, view, level, marks);

  pen.textAlign = "center";
  pen.textBaseline = "top";
  pen.lineJoin = "round";
  pen.font = `500 ${nameSize}px ${paint.family}`;
  for (const { x, y, drop, words, alpha } of view.names) {
    const [left, top] = [x * camera.zoom + camera.x, y * camera.zoom + camera.y + drop];
    if (left < -90 || left > width + 90 || top < -40 || top > height + 10) continue;
    pen.globalAlpha = alpha;
    // A halo of the ground behind the words, as a map sets a place name over its roads.
    pen.strokeStyle = paint.board;
    pen.lineWidth = 4;
    words.lines.forEach((line, at) => pen.strokeText(line, left, top + at * nameLeading));
    pen.fillStyle = paint.text;
    words.lines.forEach((line, at) => pen.fillText(line, left, top + at * nameLeading));
  }
  if (view.caption) {
    pen.globalAlpha = 1;
    pen.textAlign = "center";
    pen.textBaseline = "alphabetic";
    pen.fillStyle = paint.muted;
    pen.fillText(view.caption.text, view.caption.x * camera.zoom + camera.x, view.caption.y * camera.zoom + camera.y);
  }
  pen.globalAlpha = 1;
}
