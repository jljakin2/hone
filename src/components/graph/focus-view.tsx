"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ShapeCard } from "@/components/ui/shape-card";
import type { PlacedItem } from "@/lib/graph/graph";
import { tally } from "@/lib/graph/labels";
import { cn } from "@/lib/utils";

import { useLook } from "./look";
import { KindLine } from "./map-panels";
import { isStill } from "./map-view";
import { ShapeMark } from "./shape";

type Side = "left" | "right" | "below";
type Group = { side: Side; title: string; none?: string; items: PlacedItem[] };

// How many of each show before "more" is asked for.
const shownFirst: Record<Side, number> = { left: 4, right: 4, below: 8 };

function groupsOf(item: PlacedItem): Group[] {
  if (item.shape === "source") {
    return [
      { side: "left", title: "Linked sources", items: item.sources },
      { side: "right", title: "Atomic essays that use it", none: "Not in an atomic essay yet", items: item.essays },
      { side: "below", title: "Primitives from it", none: "No primitives taken from it yet", items: item.primitives },
    ];
  }
  if (item.shape === "essay") {
    return [
      { side: "left", title: "Sources", items: item.sources },
      { side: "right", title: "Linked atomic essays", items: item.essays },
      { side: "below", title: "Primitives it uses", none: "No primitives in it yet", items: item.primitives },
    ];
  }
  return [
    { side: "left", title: item.sources.length > 1 ? "Sources" : "Source", none: "No source named", items: item.sources },
    { side: "right", title: "Atomic essays that use it", none: "Not in an atomic essay yet", items: item.essays },
    { side: "below", title: "Linked primitives", none: "Linked to no primitive yet", items: item.primitives },
  ];
}

function noteOf(item: PlacedItem) {
  if (item.shape === "essay") return tally(item.primitives.length, "primitive");
  if (item.shape === "source") return `${item.label} · ${tally(item.primitives.length, "primitive")}`;
  return `${item.label} · ${item.essays.length ? `in ${tally(item.essays.length, "essay")}` : "not in an atomic essay yet"}`;
}

type Lines = { width: number; height: number; left: string; right: string; below: string };

// The same tilt each time for a note on the whiteboard.
const tilts = ["-rotate-1", "rotate-1", "-rotate-[0.5deg]", "rotate-[0.75deg]"];

/**
 * One item with everything it is tied to, drawn out of the map: where it came
 * from on the left, the atomic essays that use it on the right, the primitives
 * linked to it below. Any of them can be put in the middle in turn. The map
 * stays where it was behind it.
 */
export function FocusView({
  item,
  tagName,
  tintOf,
  onFocus,
  onBack,
  spotOf,
}: {
  item: PlacedItem;
  tagName: (id: string) => string;
  tintOf: (item: PlacedItem) => number;
  onFocus: (item: PlacedItem) => void;
  onBack: () => void;
  /** Where an item is in the window on the map, for its card to come from. */
  spotOf: (item: PlacedItem) => { x: number; y: number };
}) {
  const look = useLook();
  const [wider, setWider] = useState<Record<string, boolean>>({});
  const [lines, setLines] = useState<Lines | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  // Where each card last was, so one put in the middle goes there from where it stood.
  const stood = useRef(new Map<string, { x: number; y: number }>());
  const spot = useRef(spotOf);
  useEffect(() => {
    spot.current = spotOf;
  }, [spotOf]);

  useEffect(() => back.current?.focus({ preventScroll: true }), []);

  // The cards come from their places on the map to their places here.
  useLayoutEffect(() => {
    const area = board.current;
    if (!area) return;
    area.parentElement?.scrollTo({ top: 0 });
    const cards = [...area.querySelectorAll<HTMLElement>("[data-focus-item]")];
    const origin = area.parentElement!.getBoundingClientRect();
    const first = stood.current.size === 0;
    const now = new Map<string, { x: number; y: number }>();
    const near = new Map([item, ...item.near].map((one) => [one.id, one]));
    for (const card of cards) {
      const box = card.getBoundingClientRect();
      const to = { x: box.left - origin.left + box.width / 2, y: box.top - origin.top + box.height / 2 };
      const id = card.dataset.focusItem!;
      now.set(id, to);
      if (isStill()) continue;
      const was = stood.current.get(id) ?? (first ? spot.current(near.get(id)!) : null);
      const [dx, dy] = was ? [was.x - to.x, was.y - to.y] : [0, 0];
      // One from far across the map comes from its direction, not the whole way.
      const share = Math.min(1, 360 / Math.max(1, Math.hypot(dx, dy)));
      card.animate(
        [{ opacity: 0, transform: `translate(${dx * share}px, ${dy * share}px) scale(0.95)` }, { opacity: 1, transform: "none" }],
        { duration: 280, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    }
    stood.current = now;
  }, [item]);

  // The lines between them, measured off the cards where they come to rest.
  useLayoutEffect(() => {
    const area = board.current;
    if (!area) return;
    const measure = () => {
      const origin = area.getBoundingClientRect();
      // offsetLeft and offsetTop leave out the move a card is still making.
      const place = (card: HTMLElement) => {
        let [x, y] = [0, 0];
        for (let at: HTMLElement | null = card; at && at !== area; at = at.offsetParent as HTMLElement | null) [x, y] = [x + at.offsetLeft, y + at.offsetTop];
        return { x, y, width: card.offsetWidth, height: card.offsetHeight };
      };
      const cardsOn = (side: string) => [...area.querySelectorAll<HTMLElement>(`[data-focus-side="${side}"]`)].map(place);
      const [middle] = cardsOn("middle");
      const wide = getComputedStyle(area).getPropertyValue("--focus-lines").trim() === "1";
      if (!middle || !wide) return setLines(null);
      const centre = middle.y + middle.height / 2;
      const across = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
      const left = cardsOn("left").map((card) => across(card.x + card.width, card.y + card.height / 2, middle.x, centre));
      const right = cardsOn("right").map((card) => across(middle.x + middle.width, centre, card.x, card.y + card.height / 2));
      // Lines go down to the first row only, so none crosses a card on its way to the next.
      const low = cardsOn("below");
      const top = Math.min(...low.map((card) => card.y));
      const [x, y] = [middle.x + middle.width / 2, middle.y + middle.height];
      const below = low
        .filter((card) => card.y - top < 4)
        .map((card) => {
          const to = card.x + card.width / 2;
          return `M${x} ${y}C${x} ${(y + top) / 2 + 12} ${to} ${(y + top) / 2 - 12} ${to} ${top}`;
        });
      setLines({ width: origin.width, height: area.scrollHeight, left: left.join(""), right: right.join(""), below: below.join("") });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [item, wider]);

  const card = (one: PlacedItem, side: Side) => (
    <li key={one.id} data-tint={tintOf(one)} className={side === "below" ? "w-full @3xl:w-52" : undefined}>
      <ShapeCard shape={one.shape} data-focus-item={one.id} data-focus-side={side} onClick={() => onFocus(one)} sticky={look === 2 && one.shape === "primitive"} className={cn(look === 2 && one.shape === "primitive" && ["min-h-24", tilts[one.title.length % 4]])}>
        <span className="mt-0.5 flex">
          <ShapeMark shape={one.shape} filled={one.essays.length > 0} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className={cn("line-clamp-3 wrap-anywhere", one.shape !== "primitive" && "font-medium")}>{one.title}</span>
          <span className="text-xs text-(--map-quiet)">{noteOf(one)}</span>
        </span>
      </ShapeCard>
    </li>
  );

  const group = ({ side, title, none, items }: Group) => {
    const key = `${item.id} ${side}`;
    const all = wider[key] || items.length <= shownFirst[side] + 1;
    const shown = all ? items : items.slice(0, shownFirst[side]);
    const row = { left: "@3xl:col-start-1 @3xl:row-start-1", right: "@3xl:col-start-3 @3xl:row-start-1", below: "@3xl:col-span-3 @3xl:row-start-2" }[side];
    if (!items.length && !none) return null;
    return (
      <section key={side} aria-label={title} className={cn("relative flex min-w-0 flex-col gap-2", row)}>
        <h3 className={cn("text-sm font-medium text-balance", side === "below" && "@3xl:sr-only")}>
          {title} {items.length > 0 && <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span>}
        </h3>
        {items.length > 0 ? (
          <ul aria-label={title} className={side === "below" ? "flex flex-wrap justify-center gap-3" : "flex flex-col gap-3"}>
            {shown.map((one) => card(one, side))}
          </ul>
        ) : (
          <p className={cn("text-sm text-pretty text-(--map-quiet)", side === "below" && "@3xl:text-center")}>{none}</p>
        )}
        {!all && (
          <Button size="sm" variant="muted" className={side === "below" ? "self-center" : "self-start"} onClick={() => setWider((current) => ({ ...current, [key]: true }))}>
            {items.length - shown.length} more
          </Button>
        )}
      </section>
    );
  };

  return (
    <section aria-label={`Focus on ${item.title}`} data-focus-view className="absolute inset-0 z-20 overflow-y-auto">
      <div className="sticky top-0 z-10 flex w-fit p-3">
        <Button ref={back} variant="outline" onClick={onBack}>
          <ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />
          Back to the map
          <Kbd className="max-md:hidden">Esc</Kbd>
        </Button>
      </div>
      <div className="@container mx-auto flex min-h-[calc(100%-3.5rem)] w-full max-w-6xl flex-col px-4 pb-16 md:justify-center md:px-8">
        <div
          ref={board}
          className="relative grid gap-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] @3xl:items-center @3xl:gap-x-14 @3xl:gap-y-16 @3xl:[--focus-lines:1]"
        >
          {lines && (
            <svg
              aria-hidden="true"
              width={lines.width}
              height={lines.height}
              className="pointer-events-none absolute start-0 top-0 fill-none motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in"
            >
              <path d={lines.below} strokeWidth={look === 2 ? 2.25 : 1.5} strokeLinecap="round" className="stroke-(--map-line)" />
              <path d={lines.left} strokeWidth={look === 2 ? 2.5 : 1.75} strokeLinecap="round" className="stroke-(--map-ink)" />
              <path d={lines.right} strokeWidth={look === 2 ? 2.5 : 1.75} strokeLinecap="round" className="stroke-(--map-clay)" />
            </svg>
          )}
          <article
            data-focus-item={item.id}
            data-focus-side="middle"
            data-tint={tintOf(item)}
            aria-labelledby="focus-title"
            className={cn(
              "relative flex flex-col gap-2.5 rounded-xl bg-(--map-card) p-5 text-(--map-ink) shadow-lg ring-2 shadow-foreground/8 ring-(--map-clay) @3xl:col-start-2 @3xl:row-start-1",
              look === 2 && "rounded-sm",
              look === 2 && item.shape === "primitive" && "bg-(--map-note)/55",
            )}
          >
            <KindLine item={item} />
            <h2 id="focus-title" className="line-clamp-6 text-xl leading-snug font-semibold tracking-tight text-balance wrap-anywhere">
              {item.title}
            </h2>
            {item.tagIds.length > 0 && (
              <ul aria-label="Tags" className="flex flex-wrap gap-1">
                {item.tagIds
                  .map((id) => ({ id, name: tagName(id) }))
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(({ id, name }) => (
                    <li key={id}>
                      <Badge variant="outline">{name}</Badge>
                    </li>
                  ))}
              </ul>
            )}
            <Link href={item.href} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "mt-1.5 self-start")}>
              Open
            </Link>
          </article>
          {groupsOf(item).map(group)}
        </div>
      </div>
    </section>
  );
}
