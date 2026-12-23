import type { Layer } from "@/lib/graph/graph";
import type { SourceType } from "@/lib/notes/kinds";

// The three blocks and what is drawn on them, shared by the graph itself and
// by every mark of an item beside words, so the two never drift apart.

/** A layer's fill, as the name of its token. */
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

/** A source's glyph, one stroked path on a 24 by 24 grid. One with no type is a book. */
export const glyphs: Record<SourceType, string> = {
  book: "M5 5.5A1.5 1.5 0 0 1 6.5 4H19v13H6.5A1.5 1.5 0 0 0 5 18.5ZM5 18.5A1.5 1.5 0 0 0 6.5 20H19",
  article: "M6 4h12v16H6ZM9 8.5h6M9 12h6M9 15.5h3.5",
  course: "M3 9.5 12 5l9 4.5-9 4.5ZM7 11.8v4.4c1.5 1.2 3.2 1.8 5 1.8s3.5-.6 5-1.8v-4.4",
  podcast: "M12 4a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0v-4A2.5 2.5 0 0 1 12 4ZM7 11a5 5 0 0 0 10 0M12 16v4",
  video: "M4 6h16v12H4ZM10.5 9.5v5l4-2.5Z",
};

/** The six corners of an atomic essay's block, the first at the top. */
export function hexagon(x: number, y: number, r: number): [number, number][] {
  return Array.from({ length: 6 }, (_, at) => {
    const turn = (Math.PI / 3) * at - Math.PI / 2;
    return [x + r * Math.cos(turn), y + r * Math.sin(turn)];
  });
}

/** A source's square reaches this share of its radius from the middle to a side. */
export const squareHalf = 0.86;
