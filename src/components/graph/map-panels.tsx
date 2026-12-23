"use client";

import { MinusIcon, PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { type Filter, filterLabels, filters, passes, type PlacedItem } from "@/lib/graph/graph";
import { type Level, tally } from "@/lib/graph/labels";
import type { Land, Loop } from "@/lib/graph/land";
import { cn } from "@/lib/utils";

import { ShapeMark } from "./shape";

// What floats over the map. Each sits on its own small panel.

export const panelClass = "pointer-events-auto rounded-lg border bg-popover text-popover-foreground shadow-xs";

// The buttons over the map are bigger on a phone, for a thumb.
type Size = "sm" | "tap";

export function MapFilters({
  items,
  filter,
  onFilter,
  size,
}: {
  items: PlacedItem[];
  filter: Filter;
  onFilter: (filter: Filter) => void;
  size: Size;
}) {
  return (
    <div role="group" aria-label="Show" data-map-panel className={cn(panelClass, "flex max-w-full gap-0.5 overflow-x-auto p-1")}>
      {filters.map((one) => (
        <Button key={one} size={size} variant={filter === one ? "default" : "ghost"} aria-pressed={filter === one} onClick={() => onFilter(one)}>
          {filterLabels[one]}
          {one !== "everything" && <span className="tabular-nums opacity-70">{items.filter((item) => passes(one, item)).length}</span>}
        </Button>
      ))}
    </div>
  );
}

/** What each shape means, with counts. Where room is short it waits behind a button. */
export function MapLegend({ items, folded }: { items: PlacedItem[]; folded: boolean }) {
  const [open, setOpen] = useState(false);
  const primitives = items.filter((item) => item.shape === "primitive");
  const rows = [
    { shape: "source", label: "Source", count: items.filter((item) => item.shape === "source").length },
    { shape: "primitive", label: "Primitive", count: primitives.length },
    { shape: "primitive", filled: true, label: "Used in an atomic essay", count: primitives.filter((item) => item.essays.length).length },
    { shape: "essay", label: "Atomic essay", count: items.filter((item) => item.shape === "essay").length },
  ] as const;
  const list = (
    <ul aria-label="Legend" id="map-legend" data-map-panel className={cn(panelClass, "grid gap-1.5 px-3 py-2.5 text-xs")}>
      {rows.map((row) => (
        <li key={row.label} className="flex items-center gap-2">
          <span className="flex w-5 justify-center">
            <ShapeMark shape={row.shape} filled={"filled" in row} />
          </span>
          {row.label}
          <span className="ms-auto ps-3 text-muted-foreground tabular-nums">{row.count}</span>
        </li>
      ))}
    </ul>
  );
  if (!folded) return list;
  return (
    <div className="flex flex-col items-start gap-2">
      {open && list}
      <div data-map-panel className={panelClass}>
        <Button size="tap" variant="ghost" aria-expanded={open} aria-controls="map-legend" onClick={() => setOpen(!open)}>
          Legend
        </Button>
      </div>
    </div>
  );
}

const levelNames: Record<Level, string> = { topics: "Topics", tags: "Tags", titles: "Titles" };

export function MapZoom({
  levels,
  level,
  onLevel,
  onZoom,
}: {
  levels: readonly Level[];
  level: Level;
  onLevel: (level: Level) => void;
  onZoom: (by: number) => void;
}) {
  return (
    <div role="group" aria-label="Zoom" data-map-panel className={cn(panelClass, "flex flex-col p-1")}>
      <Button size="sm" variant="ghost" aria-label="Zoom in" onClick={() => onZoom(1.6)}>
        <PlusIcon aria-hidden="true" />
      </Button>
      {[...levels].reverse().map((one) => (
        <Button key={one} size="sm" variant={one === level ? "secondary" : "muted"} aria-pressed={one === level} onClick={() => onLevel(one)}>
          {levelNames[one]}
        </Button>
      ))}
      <Button size="sm" variant="ghost" aria-label="Zoom out" onClick={() => onZoom(1 / 1.6)}>
        <MinusIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

const outline = (loops: Loop[]) => loops.map((loop) => `M${loop.map(({ x, y }) => `${Math.round(x)} ${Math.round(y)}`).join("L")}Z`).join("");

/** The whole map, small, with a box round what is on screen. The box is moved by the map itself, frame by frame. */
export function MiniMap({
  land,
  boxRef,
  onGo,
}: {
  land: Land<PlacedItem>;
  boxRef: React.Ref<SVGRectElement>;
  onGo: (at: { x: number; y: number }) => void;
}) {
  const { left, top, width, height } = land.extent;
  const [x, y, w, h] = [left - 400, top - 280, width + 800, height + 560];
  return (
    <div data-map-panel className={cn(panelClass, "overflow-hidden bg-muted")}>
      {/* A shortcut for a pointer; the zoom buttons and the arrow keys do the same. */}
      <svg
        aria-hidden="true"
        viewBox={`${x} ${y} ${w} ${h}`}
        className="h-30 w-48 cursor-pointer"
        onClick={(event) => {
          const matrix = event.currentTarget.getScreenCTM();
          if (matrix) onGo(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()));
        }}
      >
        <path d={outline(land.coast)} className="fill-background" />
        <path d={outline(land.regions.flatMap((region) => region.outline))} className="fill-none stroke-ring/60" vectorEffect="non-scaling-stroke" />
        <rect ref={boxRef} className="fill-foreground/5 stroke-foreground" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** "Idea", "Book" or "Atomic essay", beside its shape. */
export function KindLine({ item }: { item: PlacedItem }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <ShapeMark shape={item.shape} filled={item.essays.length > 0} />
      {item.label}
    </p>
  );
}

function rowsOf(item: PlacedItem, tagName: (id: string) => string): [string, string][] {
  const titles = (list: PlacedItem[]) => list.map((one) => one.title).join(", ");
  const tags = item.tagIds.map(tagName).sort((a, b) => a.localeCompare(b)).join(", ") || "None";
  if (item.shape === "source") {
    return [
      ["Gave", tally(item.primitives.length, "primitive")],
      ["Used in", tally(item.essays.length, "essay")],
      ...(item.sources.length ? [["Linked to", titles(item.sources)] satisfies [string, string]] : []),
      ["Tags", tags],
    ];
  }
  return [
    [item.shape === "essay" ? "Sources" : "Source", titles(item.sources) || "None named"],
    [item.shape === "essay" ? "Uses" : "Linked to", tally(item.primitives.length, "primitive")],
    [item.shape === "essay" ? "Linked to" : "Used in", tally(item.essays.length, "essay")],
    ["Tags", tags],
  ];
}

/** What an item is and what it is tied to, with the ways on from it. */
export function ItemCard({
  item,
  tagName,
  size,
  onFocus,
  onClose,
  ref,
  className,
}: {
  item: PlacedItem;
  tagName: (id: string) => string;
  size: Size;
  onFocus: () => void;
  onClose: () => void;
  ref: React.Ref<HTMLElement>;
  className?: string;
}) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="map-card-title"
      data-map-card
      data-map-panel
      className={cn(panelClass, "flex flex-col gap-2 p-3 text-sm shadow-md outline-none", className)}
    >
      <div className="flex items-center justify-between">
        <KindLine item={item} />
        <Button size="icon-xs" variant="muted" aria-label="Close" onClick={onClose}>
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <h2 id="map-card-title" className="line-clamp-4 font-semibold text-pretty wrap-anywhere">
        {item.title}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rowsOf(item, tagName).map(([name, value]) => (
          <Fragment key={name}>
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="line-clamp-2 min-w-0 wrap-anywhere tabular-nums">{value}</dd>
          </Fragment>
        ))}
      </dl>
      <div className="mt-1 flex gap-1.5">
        <Button size={size} onClick={onFocus}>
          Focus
        </Button>
        <Link href={item.href} className={cn(buttonVariants({ size, variant: "outline" }))}>
          Open
        </Link>
      </div>
    </section>
  );
}
