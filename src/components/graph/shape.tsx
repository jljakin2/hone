import type { Shape } from "@/lib/graph/graph";

const boxes = { source: "0 0 14 16", primitive: "0 0 14 16", essay: "0 0 20 16" };
const widths = { source: 14, primitive: 14, essay: 20 };

/** The three shapes of the map, beside words: a standing book, a ring that fills once an atomic essay uses it, an index card. */
export function ShapeMark({ shape, filled = false }: { shape: Shape; filled?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox={boxes[shape]} width={widths[shape]} height={16} className="shrink-0 stroke-foreground">
      {shape === "source" && (
        <>
          <rect x="2" y="1" width="10" height="14" rx="1.5" className="fill-foreground stroke-none" />
          <path d="M5 2v12" className="stroke-background" />
        </>
      )}
      {shape === "primitive" && (
        <circle cx="7" cy="8" r="4.5" strokeWidth="1.5" className={filled ? "fill-foreground" : "fill-background"} />
      )}
      {shape === "essay" && (
        <>
          <rect x="1" y="2" width="18" height="12" rx="2" strokeWidth="1.5" className="fill-background" />
          <path d="M4.5 6.5h11M4.5 9.75h7.5" fill="none" />
        </>
      )}
    </svg>
  );
}
