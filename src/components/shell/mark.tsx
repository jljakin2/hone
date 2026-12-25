import { LayerMark } from "@/components/graph/shape";
import type { Layer } from "@/lib/graph/graph";
import type { Kind, SourceType } from "@/lib/notes/kinds";
import { cn } from "@/lib/utils";

/** What a row's mark stands for: one of the graph's layers, or a capture, which the graph does not draw. */
export type MarkOf = Layer | "capture";

/** The mark for a note of this kind, wherever it is kept. */
export function markOf({ kind, inInbox, sourceType }: { kind: Kind | null; inInbox?: boolean; sourceType?: SourceType | null }): MarkOf {
  if (inInbox) return "capture";
  if (kind === "source" || sourceType) return "source";
  if (kind === "atomic_essay") return "essay";
  return kind ?? "plain";
}

/**
 * What a thing is, at the head of its row, drawn as the graph draws it: a dot
 * in its kind's colour for a primitive, a square for a source, a hexagon for
 * an atomic essay. A capture, not yet any of these, is an open ring.
 */
export function Mark({ of, className }: { of: MarkOf; className?: string }) {
  if (of === "capture") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("size-mark shrink-0 fill-none stroke-graph-plain", className)}>
        <circle cx="10" cy="10" r="4" strokeWidth="2" />
      </svg>
    );
  }
  return <LayerMark layer={of} className={cn("size-mark", className)} />;
}
