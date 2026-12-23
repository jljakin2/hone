"use client";

import { useViewport } from "@xyflow/react";
import { LayersIcon, MinusIcon, PlusIcon, ScanIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { type Filter, filterLabels, filters, type GraphTag, type Layer, layerLabels, layerOf, layers, passes, type PlacedItem, tally } from "@/lib/graph/graph";
import { stride } from "@/lib/graph/levels";
import { cn } from "@/lib/utils";

import { LayerMark, ShapeMark } from "./shape";

// What floats over the graph, all of one make: a white pill with a soft shadow.

export const panelClass = "pointer-events-auto rounded-xl bg-popover text-popover-foreground shadow-md ring-1 shadow-foreground/5 ring-foreground/10";

// The buttons over the graph are bigger on a phone, for a thumb.
type Size = "sm" | "tap";

const rowClass = "flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 hover:bg-muted max-sm:min-h-11";

/**
 * The graph's layers, as a map has them, and its key: each row is one sort of
 * node, drawn as it is on the graph, with how many there are and a switch.
 * Under them, the three things worth looking for, which fade everything else.
 */
export function LayersMenu({
  items,
  off,
  onOff,
  filter,
  onFilter,
  size,
}: {
  items: PlacedItem[];
  off: ReadonlySet<Layer>;
  onOff: (off: ReadonlySet<Layer>) => void;
  filter: Filter | null;
  onFilter: (filter: Filter | null) => void;
  size: Size;
}) {
  const id = useId();
  const counts = new Map<Layer, number>();
  for (const item of items) counts.set(layerOf(item), (counts.get(layerOf(item)) ?? 0) + 1);
  // A primitive with no kind is rare: its row is there only when one is.
  const rows = layers.filter((layer) => layer !== "plain" || counts.has(layer));
  const on = rows.filter((layer) => !off.has(layer)).length;
  return (
    <Popover>
      <div className={cn(panelClass, "shrink-0 p-1")}>
        <Button render={<PopoverTrigger />} size={size === "tap" ? "tap" : "default"} variant="ghost">
          <LayersIcon data-icon="inline-start" aria-hidden="true" className="text-muted-foreground" />
          Layers
          {on < rows.length && (
            <span className="font-normal text-muted-foreground tabular-nums">
              {on} of {rows.length}
            </span>
          )}
        </Button>
      </div>
      <PopoverContent align="start" sideOffset={8} className="w-64 gap-1">
        <ul aria-label="Layers">
          {rows.map((layer) => (
            <li key={layer}>
              <label className={rowClass}>
                <Checkbox checked={!off.has(layer)} onCheckedChange={(checked) => onOff(new Set(checked ? [...off].filter((one) => one !== layer) : [...off, layer]))} />
                <LayerMark layer={layer} />
                <span className="flex-1">{layerLabels[layer]}</span>
                <span className="text-muted-foreground tabular-nums">{counts.get(layer) ?? 0}</span>
              </label>
            </li>
          ))}
        </ul>
        <Separator />
        <p id={id} className="px-2 pt-1.5 text-xs font-medium text-pretty text-muted-foreground">
          Keep at full strength
        </p>
        <RadioGroup aria-labelledby={id} value={filter ?? "everything"} onValueChange={(value) => onFilter(value === "everything" ? null : (value as Filter))} className="gap-0">
          {(["everything", ...filters] as const).map((one) => (
            <label key={one} className={rowClass}>
              <RadioGroupItem value={one} />
              <span className="flex-1">{one === "everything" ? "Everything" : filterLabels[one]}</span>
              {one !== "everything" && <span className="text-muted-foreground tabular-nums">{items.filter((item) => passes(one, item)).length}</span>}
            </label>
          ))}
        </RadioGroup>
      </PopoverContent>
    </Popover>
  );
}

/** The tag or the filter that is fading the rest, with how many items it keeps and a way to let it go. */
export function FilterPill({ name, count, clear, onClear, size }: { name: string; count: number; clear: string; onClear: () => void; size: Size }) {
  return (
    <p className={cn(panelClass, "flex min-h-10 min-w-0 shrink items-center gap-1.5 py-1 ps-3 pe-1 text-sm")}>
      <span className="truncate font-medium">{name}</span>
      <span className="text-muted-foreground tabular-nums">{count}</span>
      <Button size={size === "tap" ? "icon-tap" : "icon-sm"} variant="muted" aria-label={clear} onClick={onClear}>
        <XIcon aria-hidden="true" />
      </Button>
    </p>
  );
}

/** Out, how far in the graph is, in, and all of it. One press is one level of the clusters. */
export function ZoomPill({ onZoom, onFit, size }: { onZoom: (by: number) => void; onFit: () => void; size: Size }) {
  const { zoom } = useViewport();
  const icon = size === "tap" ? "icon-tap" : "icon-sm";
  return (
    <div role="group" aria-label="Zoom" className={cn(panelClass, "flex items-center gap-0.5 p-1")}>
      <Button size={icon} variant="muted" aria-label="Zoom out" onClick={() => onZoom(1 / stride)}>
        <MinusIcon aria-hidden="true" />
      </Button>
      <span className="w-11 text-center text-xs text-muted-foreground tabular-nums">{Math.round(zoom * 100)}%</span>
      <Button size={icon} variant="muted" aria-label="Zoom in" onClick={() => onZoom(stride)}>
        <PlusIcon aria-hidden="true" />
      </Button>
      <span aria-hidden="true" className="mx-1 h-4 w-px bg-border" />
      <Button size={icon} variant="muted" aria-label="Fit the whole graph" onClick={onFit}>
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
    <section ref={ref} tabIndex={-1} aria-labelledby="map-card-title" data-map-card data-map-cover className={cn(panelClass, "flex flex-col p-3.5 text-sm shadow-lg outline-none", className)}>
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
