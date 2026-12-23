import type { PlacedItem } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { stickyColour } from "@/components/ui/board-item";

/** An item's mark beside words, drawn as it is on the board: a dark book, a sticky in its kind's colour, an index card. */
export function ShapeMark({ item }: { item: Pick<PlacedItem, "shape" | "kind" | "essays"> }) {
  if (item.shape === "source") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0">
        <rect x="2.5" y="1.5" width="11" height="13" rx="1.5" className="fill-foreground" />
        <path d="M5.5 2v12" className="stroke-background" />
      </svg>
    );
  }
  if (item.shape === "essay") {
    return (
      <span aria-hidden="true" className="relative h-3 w-4 shrink-0 rounded-xs bg-card ring-1 ring-foreground/25">
        <span className="absolute inset-x-0 top-0.75 h-px bg-clay" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={cn("relative mx-0.25 size-3.5 shrink-0 overflow-hidden rounded-xs", stickyColour[item.kind ?? "plain"])}>
      {item.essays.length > 0 && <span className="absolute end-0 bottom-0 size-1.5 bg-clay [clip-path:polygon(100%_0,100%_100%,0_100%)]" />}
    </span>
  );
}
