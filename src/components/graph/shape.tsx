"use client";

import type { Shape } from "@/lib/graph/graph";

import { type LookId, useLook } from "./look";

const boxes = { source: "0 0 14 16", primitive: "0 0 14 16", essay: "0 0 20 16" };
const widths = { source: 14, primitive: 14, essay: 20 };

/** The three marks of the map, beside words: a dark book, a small quiet primitive, a clay index card. */
export function ShapeMark({ shape, filled = false, scale = 1 }: { shape: Shape; filled?: boolean; scale?: number }) {
  const look = useLook();
  return (
    <svg aria-hidden="true" viewBox={boxes[shape]} width={widths[shape] * scale} height={16 * scale} className="shrink-0">
      {shape === "source" && (
        <>
          <rect x="2" y="1" width="10" height="14" rx="1.5" className="fill-(--map-ink)" />
          <path d="M5 2v12" className="stroke-(--map-card)" />
        </>
      )}
      {shape === "primitive" && <Primitive look={look} filled={filled} />}
      {shape === "essay" &&
        (look === 2 ? (
          <>
            <rect x="1" y="2" width="18" height="12" rx="1.5" strokeWidth="1.25" className="fill-(--map-card) stroke-(--map-clay)" />
            <path d="M1 3.5a1.5 1.5 0 0 1 1.5-1.5h15a1.5 1.5 0 0 1 1.5 1.5V6H1z" className="fill-(--map-clay)" />
            <path d="M4 8.75h12M4 11.25h7" className="fill-none stroke-(--map-clay)" />
          </>
        ) : (
          <>
            <rect x="1" y="2" width="18" height="12" rx="2" className="fill-(--map-clay)" />
            <path d="M4.5 6.5h11M4.5 9.75h7" strokeWidth="1.25" className="fill-none stroke-(--map-clay-foreground)" />
          </>
        ))}
    </svg>
  );
}

function Primitive({ look, filled }: { look: LookId; filled: boolean }) {
  if (look === 2) {
    return (
      <>
        <rect x="1.5" y="2.5" width="11" height="11" rx="1" className="fill-(--map-note) stroke-(--map-ink)/35" strokeWidth="0.75" />
        {filled && <path d="M12.5 13.5h-5.5l5.5-5.5z" className="fill-(--map-clay)" />}
      </>
    );
  }
  return <circle cx="7" cy="8" r="3.75" strokeWidth="1.25" className={filled ? "fill-(--map-primitive) stroke-(--map-primitive)" : "fill-(--map-card) stroke-(--map-primitive)"} />;
}
