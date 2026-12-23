"use client";

import { useViewport } from "@xyflow/react";
import { ChevronDownIcon, MinusIcon, PlusIcon, ScanIcon, XIcon } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { type Filter, filterLabels, filters, type GraphTag, passes, type PlacedItem, tally } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { ShapeMark } from "./shape";

// What floats over the board, all of one make: a white pill with a soft shadow.

export const panelClass = "pointer-events-auto rounded-xl bg-popover text-popover-foreground shadow-md ring-1 shadow-foreground/5 ring-foreground/10";

// The buttons over the board are bigger on a phone, for a thumb.
type Size = "sm" | "tap";

/** The one menu of things to look for: what passes stays at full strength, the rest fades. */
export function ShowMenu({ items, filter, onFilter, size }: { items: PlacedItem[]; filter: Filter; onFilter: (filter: Filter) => void; size: Size }) {
  const count = (one: Filter) => items.filter((item) => passes(one, item)).length;
  return (
    <DropdownMenu>
      <div className={cn(panelClass, "shrink-0 p-1")}>
        <Button render={<DropdownMenuTrigger />} size={size === "tap" ? "tap" : "default"} variant="ghost">
          {filter === "everything" ? (
            "Show"
          ) : (
            <>
              {filterLabels[filter]}
              <span className="font-normal text-muted-foreground tabular-nums">{count(filter)}</span>
            </>
          )}
          <ChevronDownIcon data-icon="inline-end" aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </div>
      <DropdownMenuContent align="start" sideOffset={8} className="w-60">
        <DropdownMenuRadioGroup value={filter} onValueChange={(value) => onFilter(value as Filter)}>
          {filters.map((one) => (
            <DropdownMenuRadioItem key={one} value={one}>
              <span className="flex-1">{filterLabels[one]}</span>
              {one !== "everything" && <span className="text-muted-foreground tabular-nums">{count(one)}</span>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The tag picked in the search, with how many items carry it and a way to let it go. */
export function TagPill({ tag, count, onClear, size }: { tag: GraphTag; count: number; onClear: () => void; size: Size }) {
  return (
    <p className={cn(panelClass, "flex min-h-10 min-w-0 shrink items-center gap-1.5 py-1 ps-3 pe-1 text-sm")}>
      <span className="truncate font-medium">#{tag.name}</span>
      <span className="text-muted-foreground tabular-nums">{count}</span>
      <Button size={size === "tap" ? "icon-tap" : "icon-sm"} variant="muted" aria-label={`Stop showing ${tag.name}`} onClick={onClear}>
        <XIcon aria-hidden="true" />
      </Button>
    </p>
  );
}

/** Out, how far in the board is, in, and all of it. */
export function ZoomPill({ onZoom, onFit, size }: { onZoom: (by: number) => void; onFit: () => void; size: Size }) {
  const { zoom } = useViewport();
  const icon = size === "tap" ? "icon-tap" : "icon-sm";
  return (
    <div role="group" aria-label="Zoom" className={cn(panelClass, "flex items-center gap-0.5 p-1")}>
      <Button size={icon} variant="muted" aria-label="Zoom out" onClick={() => onZoom(1 / 1.5)}>
        <MinusIcon aria-hidden="true" />
      </Button>
      <span className="w-11 text-center text-xs text-muted-foreground tabular-nums">{Math.round(zoom * 100)}%</span>
      <Button size={icon} variant="muted" aria-label="Zoom in" onClick={() => onZoom(1.5)}>
        <PlusIcon aria-hidden="true" />
      </Button>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
      <Button size={icon} variant="muted" aria-label="Fit the whole board" onClick={onFit}>
        <ScanIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

/** "Idea", "Book" or "Atomic essay", beside its mark. */
export function KindLine({ item }: { item: PlacedItem }) {
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <ShapeMark item={item} />
      {item.label}
    </p>
  );
}

type Row = { name: string; value: string; none?: boolean };

function rowsOf(item: PlacedItem): Row[] {
  const titles = (list: PlacedItem[]) => list.map((one) => one.title).join(", ");
  const count = (name: string, shape: "primitive" | "essay", list: PlacedItem[]): Row => ({ name, value: tally(list.length, shape), none: !list.length });
  if (item.shape === "source") {
    return [count("Gave", "primitive", item.primitives), ...(item.sources.length ? [{ name: "Linked to", value: titles(item.sources) }] : [])];
  }
  return [
    {
      name: item.sources.length > 1 ? "Sources" : "Source",
      value: titles(item.sources) || "None",
      none: !item.sources.length,
    },
    count(item.shape === "essay" ? "Uses" : "Linked to", "primitive", item.primitives),
    count(item.shape === "essay" ? "Linked to" : "Used in", "essay", item.essays),
  ];
}

/** What the picked item is and what it is tied to, with the ways on from it. */
export function ItemCard({
  item,
  tags,
  size,
  onTag,
  onFocus,
  onClose,
  ref,
  className,
}: {
  item: PlacedItem;
  tags: GraphTag[];
  size: Size;
  onTag: (tag: GraphTag) => void;
  onFocus: () => void;
  onClose: () => void;
  ref: React.Ref<HTMLElement>;
  className?: string;
}) {
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby="map-card-title" data-map-card className={cn(panelClass, "flex flex-col p-3.5 text-sm shadow-lg outline-none", className)}>
      <div className="flex items-center justify-between">
        <KindLine item={item} />
        <Button size="icon-xs" variant="muted" aria-label="Close" onClick={onClose} className="-me-1.5 -mt-1">
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <h2 id="map-card-title" className="mt-1.5 line-clamp-4 text-base leading-snug font-semibold tracking-tight text-pretty wrap-anywhere">
        {item.title}
      </h2>
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t pt-3">
        {rowsOf(item).map(({ name, value, none }) => (
          <div key={name} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className={cn("line-clamp-2 wrap-anywhere tabular-nums", none && "text-muted-foreground")}>{value}</dd>
          </div>
        ))}
      </dl>
      {tags.length > 0 && (
        <ul aria-label="Tags" className="mt-3 flex max-h-12 flex-wrap gap-1 overflow-hidden">
          {tags.map((tag) => (
            <li key={tag.id}>
              <Badge variant="secondary" render={<button type="button" aria-label={`Show everything tagged ${tag.name}`} onClick={() => onTag(tag)} />}>
                #{tag.name}
              </Badge>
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
