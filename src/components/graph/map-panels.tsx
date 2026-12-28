"use client";

import { ChevronRightIcon, LayersIcon, MinusIcon, PlusIcon, ScanIcon, WaypointsIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { iconName, KindIcon } from "@/components/shell/icons";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Kbd } from "@/components/ui/kbd";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { type Filter, filterLabels, filters, type GraphTag, type Layer, layerLabels, layerOf, layers, passes, type PlacedItem, tally } from "@/lib/graph/graph";
import { type Depth, depths, type Shared } from "@/lib/graph/steps";
import { Picker } from "@/components/notes/picker";
import { cn } from "@/lib/utils";

import { LayerMark, ShapeMark } from "./shape";

// What floats over the graph, all of one make: a white pill with a soft shadow.

/** One press of a zoom button. */
export const stride = 1.5;

/** How the graph is drawn and how it settles, as the writer has set it: each a share of the usual. */
export type Display = { size: number; line: number; pull: number };
export const usual: Display = { size: 1, line: 1, pull: 1 };

const settings: { key: keyof Display; name: string; min: number; max: number }[] = [
  { key: "size", name: "Node size", min: 0.5, max: 2 },
  { key: "line", name: "Line thickness", min: 0.5, max: 2.5 },
  { key: "pull", name: "Pull between linked items", min: 0.4, max: 2.5 },
];

/** Whether a dialog or a menu is open over the graph and has the keys. A toast calls itself a dialog, and takes none. */
export const overGraph = () => document.querySelector('[role="dialog"]:not([data-slot="toast"]), [role="alertdialog"]:not([data-slot="toast"]), [role="menu"]') !== null;

export const panelClass = "pointer-events-auto rounded-xl bg-popover text-popover-foreground shadow-md ring-1 shadow-foreground/5 ring-foreground/10";

// The buttons over the graph are bigger on a phone, for a thumb.
type Size = "sm" | "tap";

const rowClass = "flex min-h-8 cursor-pointer items-center gap-step-2 rounded-md px-step-2 py-step-1 hover:bg-muted max-sm:min-h-11";

/**
 * The graph's layers and its key: each row is one sort of node, drawn as it is
 * on the graph, with how many there are and a switch. Under them, the three
 * things worth looking for, which fade everything else, and the settings
 * Obsidian's graph has that are worth having: how large, how thick, how tight.
 */
export function LayersMenu({
  items,
  off,
  onOff,
  filter,
  onFilter,
  display,
  onDisplay,
  size,
}: {
  items: PlacedItem[];
  off: ReadonlySet<Layer>;
  onOff: (off: ReadonlySet<Layer>) => void;
  filter: Filter | null;
  onFilter: (filter: Filter | null) => void;
  display: Display;
  onDisplay: (display: Display) => void;
  size: Size;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const counts = new Map<Layer, number>();
  for (const item of items) counts.set(layerOf(item), (counts.get(layerOf(item)) ?? 0) + 1);
  // A primitive with no kind is rare: its row is there only when one is.
  const rows = layers.filter((layer) => layer !== "plain" || counts.has(layer));
  const on = rows.filter((layer) => !off.has(layer)).length;
  return (
    <div className={cn(panelClass, "shrink-0 p-1")}>
      {/* A popover by its button on a computer; on a phone the one sheet, in the place of an item's card if one is up. */}
      <Picker
        panel
        open={open}
        onOpenChange={setOpen}
        title="Layers"
        sideOffset={8}
        className="max-h-[calc(100dvh-8rem)] w-64 gap-1 overflow-y-auto"
        trigger={
          <Button size={size === "tap" ? "tap" : "default"} variant="ghost">
            <LayersIcon data-icon="inline-start" aria-hidden="true" className="text-muted-foreground" />
            Layers
            {on < rows.length && (
              <span className="font-normal text-muted-foreground tabular-nums">
                {on} of {rows.length}
              </span>
            )}
          </Button>
        }
      >
        <ul aria-label="Layers">
          {rows.map((layer) => (
            <li key={layer}>
              <label className={rowClass}>
                <Checkbox checked={!off.has(layer)} onCheckedChange={(checked) => onOff(new Set(checked ? [...off].filter((one) => one !== layer) : [...off, layer]))} />
                <LayerMark layer={layer} />
                <KindIcon name={iconName(layer === "essay" ? "atomic essay" : layer)} />
                <span className="flex-1">{layerLabels[layer]}</span>
                <span className="text-muted-foreground tabular-nums">{counts.get(layer) ?? 0}</span>
              </label>
            </li>
          ))}
        </ul>
        <Separator />
        <p id={id} className="px-step-2 pt-step-2 text-xs font-medium text-pretty text-muted-foreground">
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
        <Separator />
        <div className="flex items-center justify-between px-step-2 pt-step-2">
          <p className="text-xs font-medium text-muted-foreground">Display</p>
          {settings.some(({ key }) => display[key] !== usual[key]) && (
            <Button size="xs" variant="muted" onClick={() => onDisplay(usual)} className="-my-1 -me-1.5">
              Reset
            </Button>
          )}
        </div>
        <div className="flex flex-col gap-step-3 px-step-2 pt-step-1 pb-step-2">
          {settings.map(({ key, name, min, max }) => (
            <div key={key} className="flex flex-col gap-step-2">
              <span id={`${id}-${key}`}>{name}</span>
              <Slider aria-labelledby={`${id}-${key}`} value={[display[key]]} min={min} max={max} step={0.05} onValueChange={(value) => onDisplay({ ...display, [key]: Array.isArray(value) ? value[0] : value })} />
            </div>
          ))}
        </div>
      </Picker>
    </div>
  );
}

/** The tag or the filter that is fading the rest, with how many items it keeps and a way to let it go. */
export function FilterPill({ name, count, clear, onClear, size }: { name: string; count: number; clear: string; onClear: () => void; size: Size }) {
  return (
    <p className={cn(panelClass, "flex min-h-10 min-w-0 shrink items-center gap-step-2 py-1 ps-3 pe-1 text-sm")}>
      <span className="truncate font-medium">{name}</span>
      <span className="text-muted-foreground tabular-nums">{count}</span>
      <Button size={size === "tap" ? "icon-tap" : "icon-sm"} variant="muted" aria-label={clear} onClick={onClear}>
        <XIcon aria-hidden="true" />
      </Button>
    </p>
  );
}

/** While a link is being made by hand: from what, to what, or why not to that, and the way out of it. */
export function LinkPill({ from, to, refused, onCancel, size }: { from: string; to: string | null; refused: string | null; onCancel: () => void; size: Size }) {
  return (
    <div className={cn(panelClass, "flex min-h-10 max-w-120 min-w-0 items-center gap-2 py-1 ps-3 pe-1 text-sm")}>
      <WaypointsIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 truncate">
        {refused ?? (to ? `Link to “${to}”` : `Pick what to link to “${from}”`)}
      </p>
      <Button size={size} variant="muted" onClick={onCancel} className="shrink-0">
        Cancel
        <Kbd className="max-md:hidden">Esc</Kbd>
      </Button>
    </div>
  );
}

/** Out, how far in the graph is, in, and all of it. The number is written by the graph as it moves. */
export function ZoomPill({ percent, onZoom, onFit, size }: { percent: React.Ref<HTMLSpanElement>; onZoom: (by: number) => void; onFit: () => void; size: Size }) {
  const icon = size === "tap" ? "icon-tap" : "icon";
  return (
    <div role="group" aria-label="Zoom" className={cn(panelClass, "flex items-center gap-0.5 p-1")}>
      <Button size={icon} variant="muted" aria-label="Zoom out" onClick={() => onZoom(1 / stride)}>
        <MinusIcon aria-hidden="true" />
      </Button>
      <span ref={percent} className="w-11 text-center text-xs text-muted-foreground tabular-nums" />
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
    <p className="flex items-center gap-step-2 text-xs text-muted-foreground">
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
  return [count(item.shape === "essay" ? "Uses" : "Linked to", "primitive", item.primitives), count(item.shape === "essay" ? "Linked to" : "Used in", "essay", item.essays)];
}

/**
 * What the picked item is and what it is tied to, with the ways on from it:
 * the path walked to it, its source, how many steps of links the graph shows
 * round it, and what two steps off is reached through two or more of its
 * links. Those are counts of the writer's own links; the card says nothing of
 * what one means.
 */
/**
 * The handle of the card when it is a phone's sheet: the same mark as every
 * other sheet's, and it is dragged the same way. The sheet follows the finger
 * down; let go past two fifths of its height, or flicked, it leaves, and
 * otherwise it comes back. It is not the shell's drawer, which is modal, and
 * the graph behind this one stays live (decision 0052).
 */
function SheetGrip({ onClose }: { onClose: () => void }) {
  const drag = useRef<{ from: number; at: number; when: number; speed: number } | null>(null);
  const sheet = (grip: HTMLElement) => grip.closest<HTMLElement>("[data-map-card]");
  const settle = (card: HTMLElement, to: string, then?: () => void) => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.style.transition = still ? "none" : "transform 220ms cubic-bezier(0.32, 0.72, 0, 1)";
    card.style.transform = to;
    if (then) window.setTimeout(then, still ? 0 : 220);
  };
  return (
    <div
      aria-hidden="true"
      className="relative -mt-2 mb-1 flex h-3 shrink-0 cursor-grab touch-none justify-center select-none after:h-1 after:w-24 after:rounded-full after:bg-muted before:absolute before:-start-3.5 before:end-9 before:-top-3 before:h-11 active:cursor-grabbing"
      onPointerDown={(event) => {
        const card = sheet(event.currentTarget);
        if (!card) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        card.style.transition = "none";
        drag.current = { from: event.clientY, at: event.clientY, when: event.timeStamp, speed: 0 };
      }}
      onPointerMove={(event) => {
        const card = sheet(event.currentTarget);
        if (!drag.current || !card) return;
        const { at, when } = drag.current;
        if (event.timeStamp > when) drag.current.speed = (event.clientY - at) / (event.timeStamp - when);
        drag.current.at = event.clientY;
        drag.current.when = event.timeStamp;
        const moved = event.clientY - drag.current.from;
        // Down, it is the finger; up, there is nowhere to go, and it says so by giving a little.
        card.style.transform = `translateY(${moved > 0 ? moved : moved * 0.15}px)`;
      }}
      onPointerUp={(event) => {
        const card = sheet(event.currentTarget);
        const held = drag.current;
        drag.current = null;
        if (!held || !card) return;
        const moved = event.clientY - held.from;
        if (moved > card.offsetHeight * 0.4 || (moved > 8 && held.speed > 0.5)) settle(card, "translateY(100%)", onClose);
        else settle(card, "translateY(0)");
      }}
      onPointerCancel={(event) => {
        const card = sheet(event.currentTarget);
        drag.current = null;
        if (card) settle(card, "translateY(0)");
      }}
    />
  );
}

export function ItemCard({
  item,
  tags,
  size,
  depth,
  onDepth,
  shared,
  trail,
  onPick,
  onEndTrail,
  onTag,
  onFocus,
  onLink,
  onClose,
  ref,
  className,
}: {
  item: PlacedItem;
  tags: GraphTag[];
  size: Size;
  depth: Depth;
  onDepth: (depth: Depth) => void;
  shared: Shared[];
  trail: PlacedItem[];
  onPick: (item: PlacedItem) => void;
  onEndTrail: () => void;
  onTag: (tag: GraphTag) => void;
  onFocus: () => void;
  /** Starts a link from it. Not given for an essay written in Hone, which is linked from its own page. */
  onLink?: () => void;
  /** Given where the card floats over the graph, as a phone's sheet does; in the shell's details panel the panel closes itself. */
  onClose?: () => void;
  ref: React.Ref<HTMLElement>;
  className?: string;
}) {
  const id = useId();
  const floats = Boolean(onClose);
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="map-card-title"
      data-map-card
      data-map-cover={floats ? "" : undefined}
      // It has the foot of a phone's screen: the dock steps away for it.
      data-hides-dock={floats ? "" : undefined}
      className={cn("flex flex-col text-sm outline-none", floats && cn(panelClass, "overflow-hidden p-step-4 shadow-lg"), className)}
    >
      {onClose && <SheetGrip onClose={onClose} />}
      <div className="flex shrink-0 items-center justify-between">
        <KindLine item={item} />
        {onClose && (
          <Button size="icon-tap" variant="muted" aria-label="Close" onClick={onClose} className="-me-2.5 -mt-2.5">
            <XIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      {trail.length > 1 && (
        <nav aria-label="Path walked" className="mt-2 flex flex-col items-start gap-step-2 border-b pb-step-3 text-xs">
          <ol className="flex w-full min-w-0 flex-wrap items-center gap-step-1">
            {trail.map((one, at) => (
              <li key={one.id} className="flex min-w-0 items-center gap-step-1">
                {at > 0 && <ChevronRightIcon aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />}
                {one === item ? (
                  <span aria-current="step" className="max-w-32 truncate font-medium">
                    {one.title}
                  </span>
                ) : (
                  <Button size="xs" variant="muted" onClick={() => onPick(one)} className="-mx-2 max-w-32 min-w-0 justify-start">
                    <span className="truncate">{one.title}</span>
                  </Button>
                )}
              </li>
            ))}
          </ol>
          <Button size="xs" variant="outline" onClick={onEndTrail}>
            End path
          </Button>
        </nav>
      )}
      <h2 id="map-card-title" className="mt-step-2 line-clamp-4 shrink-0 text-base leading-snug font-semibold tracking-tight text-pretty wrap-anywhere">
        {item.title}
      </h2>
      {/* What it is and the ways on from it scroll between its title and the two actions, which are always in reach. */}
      <div className={cn("mt-3 flex flex-col border-t pb-3", floats && "-mx-step-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-step-4")}>
        <dl className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-x-step-3 gap-y-1.5 pt-3">
          {item.shape !== "source" && (
            <div className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{item.sources.length > 1 ? "Sources" : "Source"}</dt>
              <dd className={cn("flex flex-col items-start gap-1", !item.sources.length && "text-muted-foreground")}>
                {item.sources.length
                  ? item.sources.map((source) => (
                      <span key={source.id} className="flex flex-col items-start gap-1">
                        <span className="line-clamp-2 wrap-anywhere">{source.title}</span>
                        <Button size={size === "tap" ? "tap" : "xs"} variant="outline" aria-label={`Go to source: ${source.title}`} onClick={() => onPick(source)}>
                          Go to source
                        </Button>
                      </span>
                    ))
                  : "None"}
              </dd>
            </div>
          )}
          {rowsOf(item).map(({ name, value, none }) => (
            <div key={name} className="col-span-2 grid grid-cols-subgrid">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className={cn("line-clamp-2 wrap-anywhere tabular-nums", none && "text-muted-foreground")}>{value}</dd>
            </div>
          ))}
        </dl>
        {tags.length > 0 && (
          <ul aria-label="Tags" className={cn("mt-3 flex shrink-0 flex-wrap gap-1", size === "tap" && "gap-y-6 py-3")}>
            {tags.map((tag) => (
              <li key={tag.id}>
                <Badge
                  variant="secondary"
                  // A thumb's height to press on a phone, without making the chip any taller.
                  className={cn(size === "tap" && "relative after:absolute after:inset-x-0 after:-inset-y-3")}
                  render={<button type="button" aria-label={`Show everything tagged ${tag.name}`} onClick={() => onTag(tag)} />}
                >
                  #{tag.name}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3">
          <span id={`${id}-depth`} className="text-muted-foreground">
            Steps of links shown
          </span>
          <div role="group" aria-labelledby={`${id}-depth`} className="flex gap-0.5 rounded-lg bg-muted p-0.5">
            {depths.map((one) => (
              <Button key={one} size={size === "tap" ? "icon-tap" : "icon-xs"} variant="segment" aria-pressed={one === depth} onClick={() => onDepth(one)}>
                <span className="tabular-nums">{one}</span>
              </Button>
            ))}
          </div>
        </div>
        {shared.length > 0 && (
          <div className="mt-3 border-t pt-3">
            <h3 id={`${id}-shared`} className="text-xs font-medium text-pretty text-muted-foreground">
              Two steps away, through two or more of its links
            </h3>
            <ul aria-labelledby={`${id}-shared`} className={cn("-mx-2 mt-1", floats && "max-h-36 overflow-y-auto")}>
              {shared.map(({ item: other, through }) => (
                <li key={other.id}>
                  <Button size={size === "tap" ? "tap" : "sm"} variant="ghost" onClick={() => onPick(other)} className="w-full min-w-0 justify-start">
                    <ShapeMark item={other} className="size-4" />
                    <span className="min-w-0 flex-1 truncate text-start font-normal">{other.title}</span>
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">through {through}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className={cn("flex shrink-0 gap-step-2 border-t pt-3", floats && "-mx-step-4 px-step-4")}>
        <Button size={size} onClick={onFocus} className="flex-1">
          Focus
        </Button>
        {onLink && (
          <Button size={size} variant="outline" onClick={onLink} className="flex-1">
            Link to…
          </Button>
        )}
        <Link href={item.href} className={cn(buttonVariants({ size, variant: "outline" }), "flex-1")}>
          Open
        </Link>
      </div>
    </section>
  );
}
