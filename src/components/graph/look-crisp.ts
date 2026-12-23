import type { PlacedItem } from "@/lib/graph/graph";
import { contour } from "@/lib/graph/land";
import { heights } from "@/lib/graph/relief";

import { type Look, onMap, pathOf, ruled } from "./draw";

// The app's own greys and hairlines. A region has no outline: it is seen from
// its items and the contours they raise. Clay is the only colour.

export const crisp: Look = {
  style: {
    region: { weight: 600, tracking: -0.022, by: 0.86, padX: 2, padY: 0 },
    tag: { weight: 500, tracking: -0.005 },
    cards: {
      primitive: { text: 138, most: 3, size: 12.5, left: 25, right: 10, top: 7, bottom: 6 },
      source: { text: 146, most: 3, size: 12.5, left: 26, right: 10, top: 8, bottom: 7 },
      essay: { text: 150, most: 3, size: 12.5, left: 31, right: 11, top: 8, bottom: 7 },
    },
    mark: (item: PlacedItem, level) => {
      if (item.shape === "essay") return { titles: { width: 20, height: 14 }, tags: { width: 17, height: 12 }, topics: { width: 11, height: 8 } }[level];
      const used = item.essays.length > 0;
      if (item.shape === "primitive") {
        const across = { titles: 9, tags: used ? 7.5 : 6.5, topics: used ? 4.2 : 3 }[level];
        return { width: across, height: across };
      }
      const gave = Math.min(6, item.primitives.length);
      const height = { titles: 16, tags: 11 + gave * 1.5, topics: 6 + gave * 1.5 }[level];
      return { width: Math.max(3, height * 0.6), height };
    },
  },

  survey(land) {
    const field = heights(land, 1, 1.4);
    const levels = [0.1, 0.24, 0.38, 0.53, 0.7, 0.88].map((level) => pathOf(contour(land.grid, field, level)));
    return {
      base: () => {},
      land(ctx, { camera, colours }, clear) {
        const all = ctx.globalAlpha;
        // Close to there is less ground in view to tell apart, so its greys step back.
        const near = Math.min(1, Math.max(0.4, 0.3 / camera.zoom));
        onMap(ctx, camera, () => {
          levels.forEach((level, index) => {
            ctx.globalAlpha = all * near * (index ? 0.11 : 0.55);
            ctx.fillStyle = index ? colours.line : colours.shallow;
            ctx.fill(level);
          });
        });
        ctx.save();
        ctx.clip(clear, "evenodd");
        onMap(ctx, camera, () => {
          ctx.strokeStyle = colours.line;
          levels.forEach((level, index) => {
            ctx.globalAlpha = all * (index ? 0.5 : 0.9);
            ctx.lineWidth = (index ? 0.75 : 1) / camera.zoom;
            ctx.stroke(level);
          });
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
      ctx.fillStyle = used || level === "topics" ? (used ? colours.quiet : colours.primitive) : colours.card;
      ctx.fill();
      if (level === "topics") return;
      ctx.strokeStyle = used ? colours.quiet : colours.primitive;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      return;
    }
    if (shape === "source") {
      ctx.roundRect(left, top, width, height, 1);
      ctx.fillStyle = colours.ink;
      ctx.fill();
      return;
    }
    ctx.roundRect(left, top, width, height, height * 0.2);
    ctx.fillStyle = colours.clay;
    ctx.fill();
    if (level === "topics") return;
    ctx.strokeStyle = colours["clay-foreground"];
    ctx.lineWidth = 1;
    ruled(ctx, left + width * 0.22, top + height * 0.05, { width: width * 0.56, height: height * 0.9 }, 2);
  },

  card(ctx, item, { x, y, width, height }, colours, { picked }) {
    ctx.save();
    ctx.shadowColor = `color-mix(in oklab, ${colours.shade} 9%, transparent)`;
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 7);
    ctx.fillStyle = colours.card;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = picked || item.shape === "essay" ? colours.clay : item.shape === "source" ? colours.quiet : colours.line;
    ctx.lineWidth = picked ? 2.25 : 1;
    ctx.stroke();
    const size = { primitive: { width: 8, height: 8 }, source: { width: 7, height: 13 }, essay: { width: 15, height: 11 } }[item.shape];
    this.mark(ctx, item.shape, { x: x + (item.shape === "essay" ? 16 : 13), y: y + 16 }, size, colours, { used: item.essays.length > 0, tint: 0, seed: 0.5, level: "titles" });
  },

  link(ctx, a, b, colours, { picked, essay }) {
    ctx.strokeStyle = picked || essay ? colours.clay : colours.primitive;
    ctx.lineWidth = picked ? 1.75 : 1;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    const middle = (a.x + b.x) / 2;
    ctx.bezierCurveTo(middle, a.y, middle, b.y, b.x, b.y);
    ctx.stroke();
  },

  ring(ctx, { x, y }, colours) {
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fillStyle = colours.card;
    ctx.fill();
    ctx.strokeStyle = colours.clay;
    ctx.lineWidth = 2;
    ctx.stroke();
  },

  ink: (_label, line, colours) => (line.tone === "strong" ? colours.ink : colours.quiet),
};
