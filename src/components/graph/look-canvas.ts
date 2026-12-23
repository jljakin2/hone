import type { PlacedItem } from "@/lib/graph/graph";
import { plots } from "@/lib/graph/relief";

import { type Look, onMap, pathOf, ruled } from "./draw";

// A whiteboard: soft areas on a dotted canvas, a sticky for each primitive, a
// book for each source, a white index card for each atomic essay.

const dots = 26;

function tilted(ctx: CanvasRenderingContext2D, x: number, y: number, by: number, draw: () => void) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(by);
  draw();
  ctx.restore();
}

export const canvas: Look = {
  style: {
    region: { weight: 600, tracking: -0.01, by: 0.72, padX: 12, padY: 4 },
    tag: { weight: 600 },
    cards: {
      primitive: { text: 112, most: 4, size: 12.5, left: 11, right: 11, top: 10, bottom: 8, width: 134, height: 86 },
      source: { text: 122, most: 3, size: 13, left: 24, right: 12, top: 11, bottom: 9, width: 150, height: 86 },
      essay: { text: 142, most: 3, size: 13.5, left: 14, right: 14, top: 20, bottom: 10, width: 168, height: 96 },
    },
    mark: (item: PlacedItem, level) => {
      if (item.shape === "essay") return { titles: { width: 32, height: 22 }, tags: { width: 27, height: 19 }, topics: { width: 16, height: 11 } }[level];
      if (item.shape === "primitive") {
        const across = { titles: 20, tags: 16, topics: 9 }[level];
        return { width: across, height: across };
      }
      const gave = Math.min(6, item.primitives.length);
      const height = { titles: 26 + gave, tags: 18 + gave * 1.6, topics: 9 + gave * 1.6 }[level];
      return { width: height * 0.66, height };
    },
  },

  survey(land) {
    const areas = plots(land, 2, 0.6).map((loops, index) => ({ path: pathOf(loops), tint: land.tints[index] }));
    return {
      base(ctx, { camera, width, height, colours }) {
        // The dots keep an easy distance at every zoom, as a whiteboard's do.
        let gap = dots * camera.zoom;
        while (gap < 16) gap *= 2;
        while (gap > 34) gap /= 2;
        ctx.fillStyle = colours.shallow;
        const from = (offset: number) => ((offset % gap) + gap) % gap;
        for (let x = from(camera.x); x < width; x += gap) {
          for (let y = from(camera.y); y < height; y += gap) ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
        }
      },
      land(ctx, { camera, colours }) {
        const all = ctx.globalAlpha;
        onMap(ctx, camera, () => {
          for (const { path, tint } of areas) {
            ctx.globalAlpha = all;
            ctx.fillStyle = colours.land[tint];
            ctx.fill(path);
            ctx.globalAlpha = all * 0.28;
            ctx.strokeStyle = colours.deep[tint];
            ctx.lineWidth = 1.25 / camera.zoom;
            ctx.stroke(path);
          }
        });
      },
    };
  },

  mark(ctx, shape, { x, y }, { width, height }, colours, { used, tint, seed, level }) {
    const all = ctx.globalAlpha;
    const far = level === "topics";
    tilted(ctx, x, y, shape === "essay" || seed === 0.5 ? 0 : (seed - 0.5) * 0.28, () => {
      const [left, top] = [-width / 2, -height / 2];
      const box = (round: number) => {
        ctx.beginPath();
        ctx.roundRect(left, top, width, height, round);
      };
      // The shadow a sticky throws, drawn as a shape since there are hundreds.
      ctx.globalAlpha = all * 0.13;
      ctx.fillStyle = colours.shade;
      ctx.beginPath();
      ctx.roundRect(left + 0.5, top + (far ? 1 : 2), width, height, 2);
      ctx.fill();
      ctx.globalAlpha = all;
      if (shape === "primitive") {
        box(far ? 1 : 2);
        ctx.fillStyle = colours.note[tint];
        ctx.fill();
        // One an atomic essay uses has a corner of clay.
        if (used) {
          ctx.beginPath();
          const fold = width * 0.46;
          ctx.moveTo(-left, -top);
          ctx.lineTo(-left - fold, -top);
          ctx.lineTo(-left, -top - fold);
          ctx.closePath();
          ctx.fillStyle = colours.clay;
          ctx.fill();
        }
        return;
      }
      if (shape === "source") {
        box(1.5);
        ctx.fillStyle = colours.ink;
        ctx.fill();
        ctx.fillStyle = colours.card;
        ctx.globalAlpha = all * 0.8;
        ctx.fillRect(left + width * 0.22, top, Math.max(0.75, width * 0.08), height);
        if (width > 9) ctx.fillRect(left + width * 0.46, top + height * 0.2, width * 0.34, Math.max(1, height * 0.07));
        return;
      }
      box(1.5);
      ctx.fillStyle = colours.card;
      ctx.fill();
      ctx.strokeStyle = colours.clay;
      ctx.lineWidth = far ? 1 : 1.5;
      ctx.stroke();
      ctx.fillStyle = colours.clay;
      ctx.fillRect(left, top, width, height * 0.3);
      ctx.lineWidth = 1;
      ctx.globalAlpha = all * 0.6;
      ruled(ctx, left + width * 0.18, top + height * 0.24, { width: width * 0.64, height: height * 0.76 }, 2);
    });
    ctx.globalAlpha = all;
  },

  card(ctx, item, { x, y, width, height }, colours, { tint, picked, seed }) {
    ctx.save();
    ctx.shadowColor = `color-mix(in oklab, ${colours.shade} ${picked ? 30 : 18}%, transparent)`;
    ctx.shadowBlur = picked ? 22 : 9;
    ctx.shadowOffsetY = picked ? 9 : 4;
    ctx.beginPath();
    // A sticky curls at one foot; a card and a book do not.
    if (item.shape === "primitive") {
      const curl = 2 + seed * 3;
      ctx.moveTo(x, y);
      ctx.lineTo(x + width, y);
      ctx.lineTo(x + width, y + height);
      ctx.quadraticCurveTo(x + width * 0.4, y + height + 0.5, x, y + height - curl);
      ctx.closePath();
    } else ctx.roundRect(x, y, width, height, item.shape === "source" ? [2, 5, 5, 2] : 3);
    ctx.fillStyle = item.shape === "primitive" ? colours.note[tint] : colours.card;
    ctx.fill();
    ctx.restore();
    if (picked) {
      ctx.strokeStyle = colours.clay;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.save();
    ctx.clip();
    if (item.shape === "source") {
      ctx.fillStyle = colours.ink;
      ctx.fillRect(x, y, 13, height);
      ctx.fillStyle = colours.card;
      ctx.globalAlpha *= 0.75;
      ctx.fillRect(x + 3.5, y + 9, 6, 1.5);
      ctx.fillRect(x + 3.5, y + 13, 6, 1.5);
      ctx.fillRect(x + 3.5, y + height - 13, 6, 1.5);
    } else if (item.shape === "essay") {
      ctx.fillStyle = colours.clay;
      ctx.fillRect(x, y, width, 9);
      ctx.strokeStyle = colours["clay-soft"];
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let line = y + 40; line < y + height - 6; line += 17.5) {
        ctx.moveTo(x, line);
        ctx.lineTo(x + width, line);
      }
      ctx.stroke();
    } else if (item.essays.length) {
      ctx.beginPath();
      ctx.moveTo(x + width, y + height + 1);
      ctx.lineTo(x + width - 20, y + height + 1);
      ctx.lineTo(x + width, y + height - 20);
      ctx.fillStyle = colours.clay;
      ctx.fill();
    }
    ctx.restore();
  },

  // Drawn by hand: a bow that is never quite even, and never the same twice.
  link(ctx, a, b, colours, { picked, essay, seed }) {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const bow = (seed - 0.5) * 0.34;
    const wave = (seed * 7) % 1 - 0.5;
    ctx.strokeStyle = picked || essay ? colours.clay : colours.line;
    ctx.lineWidth = picked ? 3 : 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.bezierCurveTo(
      a.x + dx * 0.3 - dy * (bow + 0.05), a.y + dy * 0.3 + dx * (bow + 0.05),
      a.x + dx * 0.7 - dy * (bow - wave * 0.16), a.y + dy * 0.7 + dx * (bow - wave * 0.16),
      b.x, b.y,
    );
    ctx.stroke();
  },

  ring(ctx, { x, y }, colours) {
    ctx.beginPath();
    ctx.roundRect(x - 17, y - 17, 34, 34, 7);
    ctx.fillStyle = colours.card;
    ctx.fill();
    ctx.strokeStyle = colours.clay;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  },

  plate(ctx, { x, y, width, height }, colours, tint) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 7);
    ctx.fillStyle = colours.deep[tint];
    ctx.fill();
  },

  ink: (label, line, colours, tint) => {
    if (label.type === "region") return line.tone === "strong" ? colours.card : colours.deep[tint];
    if (label.type === "tag") return colours.deep[tint];
    return line.tone === "strong" ? colours.ink : colours.quiet;
  },
};
