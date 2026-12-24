import type { Layer } from "@/lib/graph/graph";

// The three shapes, shared by the graph itself and by every mark of an item
// beside words, so the two never drift apart.

/** A layer's colour, as the name of its token. */
export const fillToken: Record<Layer, string> = {
  source: "--graph-source",
  essay: "--graph-essay",
  idea: "--graph-idea",
  question: "--graph-question",
  quote: "--graph-quote",
  story: "--graph-story",
  experiment: "--graph-experiment",
  plain: "--graph-plain",
};

/** The six corners of an atomic essay's hexagon, the first at the top. */
export function hexagon(x: number, y: number, r: number): [number, number][] {
  return Array.from({ length: 6 }, (_, at) => {
    const turn = (Math.PI / 3) * at - Math.PI / 2;
    return [x + r * Math.cos(turn), y + r * Math.sin(turn)];
  });
}

/** A source's square reaches this share of its radius from the middle to a side. */
export const squareHalf = 0.88;
