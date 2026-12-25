import { LayerMark } from "@/components/graph/shape";
import type { Layer } from "@/lib/graph/graph";
import type { Kind, SourceType } from "@/lib/notes/kinds";
import { cn } from "@/lib/utils";

/** How far along an atomic essay in progress is: the first of its four steps to the last. */
export type StepMark = "step-1" | "step-2" | "step-3" | "step-4";

/** What a row's mark stands for: one of the graph's layers, a capture, which the graph does not draw, or an essay's step. */
export type MarkOf = Layer | "capture" | StepMark;

/** The mark for a note of this kind, wherever it is kept. */
export function markOf({ kind, inInbox, sourceType }: { kind: Kind | null; inInbox?: boolean; sourceType?: SourceType | null }): MarkOf {
  if (inInbox) return "capture";
  if (kind === "source" || sourceType) return "source";
  if (kind === "atomic_essay") return "essay";
  return kind ?? "plain";
}

// A quarter of the ring's inside for each step reached, drawn clockwise from the top.
const wedges: Record<StepMark, string> = {
  "step-1": "M10 10 L10 5.5 A4.5 4.5 0 0 1 14.5 10 Z",
  "step-2": "M10 10 L10 5.5 A4.5 4.5 0 0 1 10 14.5 Z",
  "step-3": "M10 10 L10 5.5 A4.5 4.5 0 1 1 5.5 10 Z",
  "step-4": "M10 5.5 A4.5 4.5 0 1 1 9.99 5.5 Z",
};

/**
 * What a thing is, at the head of its row, drawn as the graph draws it: a dot
 * in its kind's colour for a primitive, a square for a source, a hexagon for
 * an atomic essay that is done. A capture, not yet any of these, is an open
 * ring; an essay in progress is a ring filled as far as its step.
 */
export function Mark({ of, className }: { of: MarkOf; className?: string }) {
  if (of === "capture") {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("size-mark shrink-0 fill-none stroke-graph-plain", className)}>
        <circle cx="10" cy="10" r="4" strokeWidth="2" />
      </svg>
    );
  }
  if (of in wedges) {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("size-mark shrink-0 fill-graph-essay stroke-graph-essay", className)}>
        <circle cx="10" cy="10" r="7" strokeWidth="1.5" fill="none" />
        <path d={wedges[of as StepMark]} stroke="none" />
      </svg>
    );
  }
  return <LayerMark layer={of as Layer} className={cn("size-mark", className)} />;
}
