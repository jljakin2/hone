import { contour, type Land } from "@/lib/graph/land";
import type { PlacedItem } from "@/lib/graph/graph";
import { heights, hillshade } from "@/lib/graph/relief";

import { type Colours, type Look, onMap, pathOf, ruled } from "./draw";

// A page from an atlas: tinted countries in a paper sea, hills where notes are
// joined up, sources as towns, primitives as small settlements.

const finer = 5;

/** A sheet of one colour, as see-through at each cell as `strength` says. */
function sheet({ grid }: Land<PlacedItem>, colour: string, strength: (at: number) => number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [grid.across, grid.down];
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(grid.across, grid.down);
  for (let at = 0; at < grid.owner.length; at++) image.data[at * 4 + 3] = 255 * Math.max(0, Math.min(1, strength(at)));
  ctx.putImageData(image, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, grid.across, grid.down);
  // Drawn again bigger and softened, so no cell shows from close to.
  const smooth = document.createElement("canvas");
  [smooth.width, smooth.height] = [grid.across * finer, grid.down * finer];
  const soft = smooth.getContext("2d")!;
  soft.imageSmoothingQuality = "high";
  soft.filter = `blur(${finer * 0.9}px)`;
  soft.drawImage(canvas, 0, 0, smooth.width, smooth.height);
  return smooth;
}

export const atlas: Look = {
  style: {
    region: { weight: 600, caps: true, tracking: 0.16, by: 0.7, padX: 4, padY: 0 },
    tag: { weight: 600, caps: true, tracking: 0.09 },
    cards: { essay: { text: 150, most: 3, size: 13, left: 12, right: 12, top: 13, bottom: 8 } },
    mark: (item, level) => {
      if (item.shape === "essay") return { titles: { width: 24, height: 17 }, tags: { width: 18, height: 13 }, topics: { width: 12, height: 9 } }[level];
      const used = item.essays.length > 0;
      if (item.shape === "primitive") {
        const across = { titles: used ? 10 : 9, tags: used ? 7.5 : 6.5, topics: used ? 4.4 : 3.2 }[level];
        return { width: across, height: across };
      }
      const gave = Math.min(6, item.primitives.length);
      const height = { titles: 18 + gave * 1.4, tags: 12 + gave * 1.6, topics: 6 + gave * 1.5 }[level];
      return { width: height * 0.68, height };
    },
  },

  survey(land, colours) {
    const field = heights(land, 0.4, 0.5);
    const lit = hillshade(field, land.grid, 2.4);
    const { grid } = land;
    const [shade, light] = [sheet(land, colours.shade, (at) => -lit[at] * 0.3), sheet(land, colours.light, (at) => lit[at] * 0.6)];
    const levels = [0.24, 0.42, 0.6, 0.78, 0.96].map((level) => pathOf(contour(grid, field, level)));
    const coast = pathOf(land.coast);
    const regions = land.regions.map((region, index) => ({ path: pathOf(region.outline), tint: land.tints[index] }));
    return {
      base: () => {},
      land(ctx, { camera, colours }, clear) {
        const { zoom } = camera;
        const all = ctx.globalAlpha;
        // Close to, one hillside fills the window: its shade steps back behind the words.
        const near = Math.min(1, Math.max(0.45, 0.4 / zoom));
        // The names stay clear of lines, not of the ground.
        onMap(ctx, camera, () => {
          ctx.lineJoin = "round";
          // The shallows round the coast, as engraved maps have them.
          ctx.strokeStyle = colours.shallow;
          for (const [out, alpha] of [[30, 0.38], [19, 0.5], [9, 0.75]]) {
            ctx.globalAlpha = all * alpha;
            ctx.lineWidth = (2 * out) / zoom ** 0.6 / 2.4;
            ctx.stroke(coast);
          }
          ctx.globalAlpha = all;
          ctx.fillStyle = colours.land[0];
          ctx.fill(coast);
          for (const { path, tint } of regions) {
            ctx.save();
            ctx.clip(path);
            ctx.fillStyle = colours.land[tint];
            ctx.fill(path);
            ctx.fillStyle = colours.deep[tint];
            for (const level of levels) {
              ctx.globalAlpha = all * near * 0.055;
              ctx.fill(level);
            }
            // A band of its own colour inside each border.
            ctx.strokeStyle = colours.deep[tint];
            ctx.globalAlpha = all * 0.13;
            ctx.lineWidth = 12 / zoom ** 0.75 / 1.5;
            ctx.stroke(path);
            ctx.restore();
          }
          ctx.save();
          ctx.clip(coast);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.globalAlpha = all * near;
          const [x, y] = [grid.left - grid.cell / 2, grid.top - grid.cell / 2];
          ctx.drawImage(shade, x, y, grid.across * grid.cell, grid.down * grid.cell);
          ctx.drawImage(light, x, y, grid.across * grid.cell, grid.down * grid.cell);
          ctx.restore();
        });
        ctx.save();
        ctx.clip(clear, "evenodd");
        onMap(ctx, camera, () => {
          ctx.lineJoin = "round";
          ctx.save();
          ctx.clip(coast);
          ctx.strokeStyle = colours.line;
          ctx.lineWidth = 0.6 / zoom;
          ctx.globalAlpha = all * 0.28;
          levels.forEach((level) => ctx.stroke(level));
          ctx.globalAlpha = all * 0.75;
          ctx.lineWidth = 1 / zoom;
          ctx.setLineDash([7 / zoom, 3 / zoom, 1.5 / zoom, 3 / zoom]);
          regions.forEach(({ path }) => ctx.stroke(path));
          ctx.restore();
          ctx.globalAlpha = all;
          ctx.strokeStyle = colours.line;
          ctx.lineWidth = 1.25 / zoom;
          ctx.stroke(coast);
        });
        ctx.restore();
      },
    };
  },

  mark(ctx, shape, { x, y }, { width, height }, colours, { used, level }) {
    const [left, top] = [x - width / 2, y - height / 2];
    ctx.beginPath();
    if (shape === "primitive") {
      ctx.arc(x, y, width / 2, 0, Math.PI * 2);
      ctx.fillStyle = used || level === "topics" ? colours.primitive : colours.card;
      ctx.fill();
      if (level === "topics") return;
      ctx.strokeStyle = colours.primitive;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      return;
    }
    if (shape === "source") {
      ctx.roundRect(left, top, width, height, Math.min(1.5, width / 5));
      ctx.fillStyle = colours.ink;
      ctx.fill();
      if (width < 5) return;
      ctx.fillStyle = colours.card;
      ctx.fillRect(left + width * 0.24, top + height * 0.1, Math.max(0.75, width * 0.09), height * 0.8);
      return;
    }
    ctx.roundRect(left, top, width, height, height * 0.16);
    ctx.fillStyle = colours.clay;
    ctx.fill();
    ctx.strokeStyle = colours.card;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = colours["clay-foreground"];
    ctx.lineWidth = Math.max(0.8, height * 0.08);
    ruled(ctx, left + width * 0.2, top + height * 0.06, { width: width * 0.6, height: height * 0.88 }, 2);
  },

  card(ctx, _item, { x, y, width, height }, colours, { picked }) {
    ctx.save();
    ctx.shadowColor = `color-mix(in oklab, ${colours.shade} 26%, transparent)`;
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 4);
    ctx.fillStyle = colours.card;
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = colours.clay;
    ctx.fillRect(x, y, width, 5);
    ctx.restore();
    ctx.strokeStyle = colours.clay;
    ctx.lineWidth = picked ? 2.5 : 1;
    ctx.stroke();
  },

  link(ctx, a, b, colours, { picked, essay }) {
    ctx.strokeStyle = picked || essay ? colours.clay : colours.line;
    ctx.lineWidth = picked ? 2.25 : essay ? 1.5 : 1.25;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2 - (b.y - a.y) * 0.1, (a.y + b.y) / 2 + (b.x - a.x) * 0.1, b.x, b.y);
    ctx.stroke();
  },

  ring(ctx, { x, y }, colours) {
    for (const [reach, colour, alpha] of [[21, colours.clay, 0.2], [14, colours.card, 1]] as const) {
      const all = ctx.globalAlpha;
      ctx.globalAlpha = all * alpha;
      ctx.beginPath();
      ctx.arc(x, y, reach, 0, Math.PI * 2);
      ctx.fillStyle = colour;
      ctx.fill();
      ctx.globalAlpha = all;
    }
    ctx.strokeStyle = colours.clay;
    ctx.lineWidth = 2.25;
    ctx.stroke();
  },

  ink: (label, line, colours: Colours, tint) => (label.type === "tag" || (label.type === "region" && line.tone === "quiet") ? colours.deep[tint] : line.tone === "strong" ? colours.ink : colours.quiet),
};
