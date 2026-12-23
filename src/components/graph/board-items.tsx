"use client";

import { memo } from "react";

import { BoardItem, stickyColour } from "@/components/ui/board-item";
import type { PlacedItem } from "@/lib/graph/graph";
import type { Heading } from "@/lib/graph/layout";
import { cn } from "@/lib/utils";

const MemoItem = memo(BoardItem);

/** Every item, drawn once. Zooming and picking change attributes on the board, not these. */
export const BoardItems = memo(function BoardItems({ items }: { items: PlacedItem[] }) {
  return items.map((item) => <MemoItem key={item.id} item={item} />);
});

/** The name over a part of the board. It grows with the board but never shrinks past reading. */
export function BoardHeading({ heading }: { heading: Heading }) {
  return (
    <p
      style={{ left: heading.x, top: heading.y }}
      className={cn(
        "absolute flex -translate-y-full items-center gap-[0.45em] leading-none whitespace-nowrap",
        heading.sub ? "text-[length:max(17px,calc(12px*var(--inv)))] font-medium text-muted-foreground" : "text-[length:max(26px,calc(13.5px*var(--inv)))] font-semibold tracking-tight",
      )}
    >
      {heading.sub && <span aria-hidden="true" className={cn("size-[0.8em] rounded-[0.12em]", stickyColour[heading.kind ?? "plain"])} />}
      {heading.text}
      <span className="font-normal text-muted-foreground tabular-nums">{heading.count}</span>
    </p>
  );
}

const elbow = (from: number, to: number) => from + (to - from) / 2;

/** A curve from the edge of one item to the edge of another, leaving and arriving square to the edge. */
function curve(a: PlacedItem, b: PlacedItem): { d: string; ends: [number, number][] } {
  const [ax, ay, bx, by] = [a.x + a.width / 2, a.y + a.height / 2, b.x + b.width / 2, b.y + b.height / 2];
  const apart = {
    x: Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width)),
    y: Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height)),
  };
  if (apart.y >= apart.x) {
    const [y1, y2] = by > ay ? [a.y + a.height, b.y] : [a.y, b.y + b.height];
    return {
      d: `M${ax} ${y1}C${ax} ${elbow(y1, y2)} ${bx} ${elbow(y1, y2)} ${bx} ${y2}`,
      ends: [
        [ax, y1],
        [bx, y2],
      ],
    };
  }
  const [x1, x2] = bx > ax ? [a.x + a.width, b.x] : [a.x, b.x + b.width];
  return {
    d: `M${x1} ${ay}C${elbow(x1, x2)} ${ay} ${elbow(x1, x2)} ${by} ${x2} ${by}`,
    ends: [
      [x1, ay],
      [x2, by],
    ],
  };
}

/** The links of one item, and only while it is pointed at or picked. A line to or from an atomic essay is clay. */
export function Connectors({ links }: { links: [PlacedItem, PlacedItem][] }) {
  return (
    <svg
      aria-hidden="true"
      width="1"
      height="1"
      className="pointer-events-none absolute start-0 top-0 z-2 overflow-visible fill-none motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in"
    >
      {links.map(([a, b]) => {
        const { d, ends } = curve(a, b);
        const clay = a.shape === "essay" || b.shape === "essay";
        return (
          <g key={`${a.id} ${b.id}`} className={clay ? "fill-clay stroke-clay" : "fill-foreground stroke-foreground"}>
            <path d={d} fill="none" strokeLinecap="round" className="[stroke-width:calc(1.5px*var(--inv))]" />
            {ends.map(([x, y], at) => (
              <circle key={at} cx={x} cy={y} stroke="none" className="[r:calc(3.5px*var(--inv))]" />
            ))}
          </g>
        );
      })}
    </svg>
  );
}
