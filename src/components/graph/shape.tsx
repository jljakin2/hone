import { type Layer, layerOf, type PlacedItem } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { hexagon, squareHalf } from "./shapes";

const fills: Record<Layer, string> = {
  source: "fill-graph-source",
  essay: "fill-graph-essay",
  idea: "fill-graph-idea",
  question: "fill-graph-question",
  quote: "fill-graph-quote",
  story: "fill-graph-story",
  experiment: "fill-graph-experiment",
  plain: "fill-graph-plain",
};

/** A layer's mark beside words, drawn as it is on the graph: a small square for a source, a hexagon for an atomic essay, a dot in its kind's colour for a primitive. */
export function LayerMark({ layer, className }: { layer: Layer; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("size-5 shrink-0", fills[layer], className)}>
      {layer === "source" ? (
        <rect x={10 - 6 * squareHalf} y={10 - 6 * squareHalf} width={12 * squareHalf} height={12 * squareHalf} rx="1.8" />
      ) : layer === "essay" ? (
        <polygon points={hexagon(10, 10, 7.5).join(" ")} />
      ) : (
        <circle cx="10" cy="10" r="4.5" />
      )}
    </svg>
  );
}

/** An item's mark beside words. */
export function ShapeMark({ item, className }: { item: Pick<PlacedItem, "shape" | "kind">; className?: string }) {
  return <LayerMark layer={layerOf(item)} className={className} />;
}
