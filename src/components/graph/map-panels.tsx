"use client";

import { MinusIcon, PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { type Filter, filterLabels, filters, passes, type PlacedItem, type Shape } from "@/lib/graph/graph";
import { type Level, tally } from "@/lib/graph/labels";
import type { Land, Loop } from "@/lib/graph/land";
import { cn } from "@/lib/utils";

import { useLook } from "./look";
import { ShapeMark } from "./shape";

// What floats over the map: one bar along the top, the key at one foot and the
// way round it at the other, all of one make.

export const panelClass =
  "pointer-events-auto rounded-xl bg-(--map-card) text-(--map-ink) shadow-md ring-1 shadow-foreground/6 ring-foreground/10";

// The buttons over the map are bigger on a phone, for a thumb.
type Size = "sm" | "tap";

/** The bar along the top: search, where on the map this is, and the filters. */
export function MapBar({ search, here, filters: choices }: { search: React.ReactNode; here: { region: string; tag: string | null } | null; filters: React.ReactNode }) {
  const look = useLook();
  return (
    <div
      data-map-panel
      className={cn(
        "absolute z-10 flex flex-wrap items-center gap-x-1 gap-y-1",
        look === 3 ? "pointer-events-auto inset-x-0 top-0 border-b bg-(--map-card) px-2 py-1.5 text-(--map-ink)" : cn(panelClass, "inset-x-3 top-3 p-1.5"),
      )}
    >
      {search}
      {here && (
        <p className="flex min-w-0 flex-1 items-center gap-1.5 truncate border-s ps-3.5 text-sm max-sm:hidden">
          <span className={here.tag ? "text-(--map-quiet)" : "font-medium"}>{here.region}</span>
          {here.tag && (
            <>
              <span aria-hidden="true" className="text-(--map-quiet)">/</span>
              <span className="truncate font-medium">{here.tag}</span>
            </>
          )}
        </p>
      )}
      <div className="ms-auto max-w-full overflow-x-auto [scrollbar-width:none] max-sm:w-full max-sm:border-t max-sm:pt-1">{choices}</div>
    </div>
  );
}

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
    <div role="group" aria-label="Show" className="flex w-max gap-0.5">
      {filters.map((one) => (
        <Button key={one} size={size} variant={filter === one ? "secondary" : "muted"} aria-pressed={filter === one} onClick={() => onFilter(one)}>
          {filterLabels[one]}
          {one !== "everything" && <span className="font-normal tabular-nums">{items.filter((item) => passes(one, item)).length}</span>}
        </Button>
      ))}
    </div>
  );
}

/** What each mark means, with counts. Where room is short it waits behind a button. */
export function MapLegend({ items, folded }: { items: PlacedItem[]; folded: boolean }) {
  const look = useLook();
  const [open, setOpen] = useState(false);
  const count = (shape: Shape) => items.filter((item) => item.shape === shape).length;
  const used = items.filter((item) => item.shape === "primitive" && item.essays.length).length;
  const rows = [
    { shape: "source", label: "Sources", count: count("source") },
    { shape: "primitive", label: "Primitives", count: count("primitive") },
    { shape: "primitive", filled: true, label: "In an atomic essay", count: used },
    { shape: "essay", label: "Atomic essays", count: count("essay") },
  ] as const;
  const strip = look === 3 && !folded;
  const rail = look === 2 && !folded;
  const list = (
    <div id="map-legend" data-map-panel className={cn(panelClass, "text-xs", rail ? "p-1.5" : strip ? "px-3 py-2" : "px-3.5 py-3")}>
      <ul aria-label="Legend" className={cn(strip ? "flex gap-4" : rail ? "flex w-19 flex-col" : "grid gap-2")}>
        {rows.map((row) =>
          rail ? (
            <li key={row.label} className="flex flex-col items-center gap-1 rounded-lg py-2 text-center leading-tight text-balance">
              <ShapeMark shape={row.shape} filled={"filled" in row} scale={1.6} />
              <span className="mt-0.5">{row.label}</span>
              <span className="text-(--map-quiet) tabular-nums">{row.count}</span>
            </li>
          ) : (
            <li key={row.label} className="flex items-center gap-2">
              <span className={cn("flex justify-center", !strip && "w-5")}>
                <ShapeMark shape={row.shape} filled={"filled" in row} />
              </span>
              {row.label}
              <span className={cn("text-(--map-quiet) tabular-nums", !strip && "ms-auto ps-4")}>{row.count}</span>
            </li>
          ),
        )}
      </ul>
      {look === 1 && (
        <p className="mt-3 flex items-center gap-2 border-t pt-2.5 text-(--map-quiet)">
          Loose
          <span aria-hidden="true" className="h-2 flex-1 rounded-full bg-linear-to-r from-(--map-land-1) to-(--map-deep-1) opacity-70" />
          Tied together
        </p>
      )}
    </div>
  );
  if (!folded) return list;
  return (
    <div className="flex flex-col items-start gap-2">
      {open && list}
      <div data-map-panel className={cn(panelClass, "p-1")}>
        <Button size="tap" variant="ghost" aria-expanded={open} aria-controls="map-legend" onClick={() => setOpen(!open)}>
          Key
        </Button>
      </div>
    </div>
  );
}

const levelNames: Record<Level, string> = { topics: "Topics", tags: "Tags", titles: "Titles" };

/** The ways round the map: the small map, when there is more than what is in view, over the zoom. */
export function MapWays({
  levels,
  level,
  onLevel,
  onZoom,
  size,
  children,
}: {
  levels: readonly Level[];
  level: Level;
  onLevel: (level: Level) => void;
  onZoom: (by: number) => void;
  size: Size;
  children?: React.ReactNode;
}) {
  const icon = size === "tap" ? "icon-tap" : "icon-sm";
  return (
    <div data-map-panel className={cn(panelClass, "overflow-hidden")}>
      {children}
      <div role="group" aria-label="Zoom" className="flex items-center justify-between gap-0.5 p-1">
        <Button size={icon} variant="muted" aria-label="Zoom out" onClick={() => onZoom(1 / 1.6)}>
          <MinusIcon aria-hidden="true" />
        </Button>
        {levels.map((one) => (
          <Button key={one} size={size} variant={one === level ? "secondary" : "muted"} aria-pressed={one === level} onClick={() => onLevel(one)} className="max-sm:w-15">
            {levelNames[one]}
          </Button>
        ))}
        <Button size={icon} variant="muted" aria-label="Zoom in" onClick={() => onZoom(1.6)}>
          <PlusIcon aria-hidden="true" />
        </Button>
      </div>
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
  const look = useLook();
  const { left, top, width, height } = land.extent;
  const [x, y, w, h] = [left - 400, top - 280, width + 800, height + 560];
  return (
    // A shortcut for a pointer; the zoom buttons and the arrow keys do the same.
    <svg
      aria-hidden="true"
      viewBox={`${x} ${y} ${w} ${h}`}
      className="h-34 w-full cursor-pointer border-b bg-(--map-ground)"
      onClick={(event) => {
        const matrix = event.currentTarget.getScreenCTM();
        if (matrix) onGo(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()));
      }}
    >
      {look !== 3 &&
        land.regions.map((region, index) => (
          <path key={region.id} d={outline(region.outline)} style={{ fill: `var(--map-land-${land.tints[index]})` }} className="stroke-(--map-line)" strokeWidth="0.75" vectorEffect="non-scaling-stroke" />
        ))}
      {/* Seen this small, the map is its dots. */}
      {look === 3 && land.regions.flatMap((region) => region.items).map((item) => (
        <circle key={item.id} cx={item.x} cy={item.y} r={item.shape === "essay" ? 46 : item.shape === "source" ? 34 : 26} className={{ essay: "fill-(--map-clay)", source: "fill-(--map-ink)", primitive: "fill-(--map-line)" }[item.shape]} />
      ))}
      <rect ref={boxRef} rx="40" className="fill-(--map-clay)/10 stroke-(--map-clay)" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** "Idea", "Book" or "Atomic essay", beside its shape. */
export function KindLine({ item }: { item: PlacedItem }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-(--map-quiet)">
      <ShapeMark shape={item.shape} filled={item.essays.length > 0} />
      {item.label}
    </p>
  );
}

type Row = { name: string; shape: Shape; value: string; none?: boolean };

function rowsOf(item: PlacedItem): Row[] {
  const titles = (list: PlacedItem[]) => list.map((one) => one.title).join(", ");
  const count = (name: string, shape: Shape, list: PlacedItem[]): Row => ({ name, shape, value: tally(list.length, shape), none: !list.length });
  if (item.shape === "source") {
    return [
      count("Gave", "primitive", item.primitives),
      count("Used in", "essay", item.essays),
      ...(item.sources.length ? [{ name: "Linked to", shape: "source", value: titles(item.sources) } satisfies Row] : []),
    ];
  }
  return [
    { name: item.sources.length > 1 ? "Sources" : "Source", shape: "source", value: titles(item.sources) || "No source named", none: !item.sources.length },
    count(item.shape === "essay" ? "Uses" : "Linked to", "primitive", item.primitives),
    count(item.shape === "essay" ? "Linked to" : "Used in", "essay", item.essays),
  ];
}

/** What an item is and what it is tied to, with the ways on from it. */
export function ItemCard({
  item,
  tagName,
  tint,
  size,
  onFocus,
  onClose,
  ref,
  className,
}: {
  item: PlacedItem;
  tagName: (id: string) => string;
  /** Its region's tint. */
  tint: number;
  size: Size;
  onFocus: () => void;
  onClose: () => void;
  ref: React.Ref<HTMLElement>;
  className?: string;
}) {
  const tags = item.tagIds.map((id) => ({ id, name: tagName(id) })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="map-card-title"
      data-map-card
      data-tint={tint}
      data-map-panel
      className={cn(panelClass, "flex flex-col p-3.5 text-sm shadow-lg shadow-foreground/12 outline-none", className)}
    >
      <div className="flex items-center justify-between">
        <KindLine item={item} />
        <Button size="icon-xs" variant="muted" aria-label="Close" onClick={onClose} className="-me-1.5 -mt-1">
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <h2 id="map-card-title" className="mt-1.5 line-clamp-3 text-base leading-snug font-semibold tracking-tight text-pretty wrap-anywhere">
        {item.title}
      </h2>
      <dl className="mt-3 grid gap-1.5 border-t pt-3">
        {rowsOf(item).map(({ name, shape, value, none }) => (
          <div key={name} className="flex items-start gap-2">
            <dt className="flex size-5 shrink-0 items-center justify-center">
              <span className="sr-only">{name}</span>
              <span className={cn("contents", none && "[&>svg]:opacity-40")}>
                <ShapeMark shape={shape} filled={item.shape === "essay"} />
              </span>
            </dt>
            <dd className={cn("line-clamp-2 min-w-0 wrap-anywhere tabular-nums", none && "text-(--map-quiet)")}>{value}</dd>
          </div>
        ))}
      </dl>
      {tags.length > 0 && (
        <ul aria-label="Tags" className="mt-3 flex max-h-11 flex-wrap gap-1 overflow-hidden">
          {tags.map(({ id, name }) => (
            <li key={id}>
              <Badge variant="secondary">{name}</Badge>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3.5 flex gap-1.5">
        <Button size={size} onClick={onFocus} className="flex-1">
          Focus
        </Button>
        <Link href={item.href} className={cn(buttonVariants({ size, variant: "outline" }), "flex-1")}>
          Open
        </Link>
      </div>
    </section>
  );
}
