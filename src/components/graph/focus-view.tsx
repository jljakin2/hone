"use client";

import { ArrowLeftIcon, FocusIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { linkActions, WithMenu } from "@/components/shell/menu";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ShapeCard } from "@/components/ui/shape-card";
import { around, type Chain, type Hung, madeFrom } from "@/lib/graph/focus";
import { type GraphTag, type PlacedItem, tally } from "@/lib/graph/graph";
import { cn } from "@/lib/utils";

import { isStill } from "./graph-map";
import { KindLine } from "./map-panels";
import { ShapeMark } from "./shape";

type Side = "above" | "below";

/** How many cards of a group are shown before "more" is pressed, where they are not in rows. */
const shownFirst = 4;
/** The room a card has in a row, its share of the gaps with it. */
const cardRoom = 200;

const titles = {
  above: { first: "Made from it", second: "Made from those" },
  below: { first: "What it came from", second: "What those came from" },
};

/** What is said where nothing is on a side yet. A source came from nothing here, and nothing is made from an essay. */
function noneOf(item: PlacedItem, side: Side): string | null {
  if (item.shape === "primitive") return side === "above" ? "Not in an atomic essay yet" : "No source named";
  if (item.shape === "source") return side === "above" ? "No primitives taken from it yet" : null;
  return side === "below" ? "No primitives in it yet" : null;
}

function noteOf(item: PlacedItem) {
  if (item.shape === "essay") return tally(item.primitives.length, "primitive");
  if (item.shape === "source") return `${item.label} · ${tally(madeFrom(item).filter((one) => one.shape === "primitive").length, "primitive")}`;
  return `${item.label} · ${item.essays.length ? `in ${tally(item.essays.length, "essay")}` : "not in an atomic essay yet"}`;
}

/** Of a card a step further on: how many of the first step it is tied to. */
const hungNote = ({ item, from }: Hung) => `${item.shape === "essay" ? "Uses" : `${item.label} · gave`} ${from.length} of those`;

type Lines = { width: number; height: number; near: string; far: string };

/** The centre of each card in the view, as it stands in the window. */
function centresIn(view: HTMLElement) {
  const origin = view.getBoundingClientRect();
  return new Map(
    [...view.querySelectorAll<HTMLElement>("[data-focus-item]")].map((card) => {
      const box = card.getBoundingClientRect();
      return [card.dataset.focusItem!, { x: box.left - origin.left + box.width / 2, y: box.top - origin.top + box.height / 2 }];
    }),
  );
}

/**
 * One item with everything it is tied to, drawn out of the graph: what it came
 * from below it, what was made from it above it, each a step further where
 * there is one, and what is only linked to it beside it. Any of them can be put
 * in the middle in turn, and the rest is arranged round that (decision 0067).
 * The graph stays where it was behind it.
 */
export function FocusView({
  item,
  size,
  tags,
  onFocus,
  onBack,
  spotOf,
}: {
  item: PlacedItem;
  /** How many items the graph has. */
  size: number;
  tags: GraphTag[];
  onFocus: (item: PlacedItem) => void;
  onBack: () => void;
  /** Where an item is in the window on the graph, for its card to come from. */
  spotOf: (item: PlacedItem) => { x: number; y: number };
}) {
  const [wider, setWider] = useState<Record<string, boolean>>({});
  const [lines, setLines] = useState<Lines | null>(null);
  // How many cards a row holds: 0 where the page is too narrow for rows, null until it is measured.
  const [across, setAcross] = useState<number | null>(null);
  const view = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  // Where each card stood as another was put in the middle, so each goes to its new place from there.
  const stood = useRef<ReturnType<typeof centresIn> | null>(null);
  // The item the cards were last arranged round: a link changed behind them moves nothing.
  const arranged = useRef<string | null>(null);
  // Where the middle stood as "more" was pressed on a wide page, so it stays there as the rows open.
  const held = useRef<number | null>(null);
  const spot = useRef(spotOf);
  useEffect(() => {
    spot.current = spotOf;
  }, [spotOf]);

  // The card pressed may be gone from where it was: the keys start again from the top.
  useEffect(() => back.current?.focus({ preventScroll: true }), [item.id]);

  const { above, below, beside, close } = useMemo(() => around(item, size), [item, size]);
  const measured = across !== null;

  // The picked card is in view, whatever is over it, and the cards come from their places on the graph to their places here.
  useLayoutEffect(() => {
    const area = view.current;
    if (!area || !measured || arranged.current === item.id) return;
    arranged.current = item.id;
    area.scrollTop += centresIn(area).get(item.id)!.y - area.clientHeight / 2;
    if (isStill()) return;
    const now = centresIn(area);
    const placed = new Map([item, ...item.near, ...[...above.second, ...below.second, ...close].map((one) => one.item)].map((one) => [one.id, one]));
    for (const card of area.querySelectorAll<HTMLElement>("[data-focus-item]")) {
      const id = card.dataset.focusItem!;
      const to = now.get(id)!;
      const was = stood.current ? stood.current.get(id) : spot.current(placed.get(id)!);
      const [dx, dy] = was ? [was.x - to.x, was.y - to.y] : [0, 0];
      // One from far across the graph comes from its direction, not the whole way.
      const share = Math.min(1, 360 / Math.max(1, Math.hypot(dx, dy)));
      card.animate(
        [
          {
            opacity: 0,
            transform: `translate(${dx * share}px, ${dy * share}px) scale(0.95)`,
          },
          { opacity: 1, transform: "none" },
        ],
        { duration: 280, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    }
  }, [item, above, below, close, measured]);

  useLayoutEffect(() => {
    if (held.current === null) return;
    view.current!.scrollTop += centresIn(view.current!).get(item.id)!.y - held.current;
    held.current = null;
  }, [wider, item.id]);

  // The lines between them, measured off the cards where they come to rest.
  useLayoutEffect(() => {
    const area = board.current;
    if (!area) return;
    const measure = () => {
      // offsetLeft and offsetTop leave out the move a card is still making.
      const place = (one: HTMLElement) => {
        let [x, y] = [0, 0];
        for (let at: HTMLElement | null = one; at && at !== area; at = at.offsetParent as HTMLElement | null) [x, y] = [x + at.offsetLeft, y + at.offsetTop];
        return { id: one.dataset.focusItem, x: x + one.offsetWidth / 2, left: x, right: x + one.offsetWidth, top: y, bottom: y + one.offsetHeight };
      };
      const placesOf = (name: string) => [...area.querySelectorAll<HTMLElement>(`[data-focus-side="${name}"]`)].map(place);
      const wide = getComputedStyle(area).getPropertyValue("--focus-lines").trim() === "1";
      setAcross(wide ? Math.floor(area.offsetWidth / cardRoom) : 0);
      const [middle] = placesOf("middle");
      if (!middle || !wide) return setLines(null);
      // Straight, as every line of the graph is.
      const line = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}L${x2} ${y2}`;
      const centre = (middle.top + middle.bottom) / 2;
      const near = placesOf("beside").map((card) => line(middle.left, centre, card.right, (card.top + card.bottom) / 2));
      const far: string[] = [];
      for (const [side, { second }] of [["above", above], ["below", below]] as const) {
        const down = side === "below";
        const first = placesOf(side);
        const [label] = placesOf(`${side}-label`);
        if (!first.length || !label) continue;
        // Of a group in several rows, only the row on the edge has a clear way: a line to another would run behind a card.
        const row = (cards: typeof first, last: boolean) => {
          const edge = Math[last ? "max" : "min"](...cards.map((card) => card.top));
          return cards.filter((card) => Math.abs(card.top - edge) < 4);
        };
        // To the group's name, which stands on the line, and from there to each card.
        near.push(line(middle.x, down ? middle.bottom : middle.top, middle.x, down ? label.bottom : label.top));
        for (const card of row(first, !down)) near.push(line(middle.x, down ? label.bottom : label.top, card.x, down ? card.top : card.bottom));
        const holders = row(first, down);
        for (const card of row(placesOf(`${side}-second`), !down)) {
          const from = second.find((one) => one.item.id === card.id)!.from;
          for (const holder of holders.filter(({ id }) => from.some((one) => one.id === id))) {
            far.push(line(holder.x, down ? holder.bottom : holder.top, card.x, down ? card.top : card.bottom));
          }
        }
      }
      setLines({ width: area.offsetWidth, height: area.offsetHeight, near: near.join(""), far: far.join("") });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [above, below, wider, across]);

  const putInMiddle = (one: PlacedItem) => {
    stood.current = centresIn(view.current!);
    onFocus(one);
  };

  const card = (one: PlacedItem, side: string, note = noteOf(one), quiet = false) => (
    <WithMenu
      label={`More for ${one.title}`}
      groups={[[{ id: "focus", label: "Focus", icon: <FocusIcon aria-hidden="true" />, onSelect: () => putInMiddle(one) }], linkActions(one.href)]}
    >
      <ShapeCard data-focus-item={one.id} data-focus-side={side} quiet={quiet} onClick={() => putInMiddle(one)} className="h-full">
        <ShapeMark item={one} className="mt-px" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className={cn("line-clamp-4 leading-snug wrap-anywhere", !quiet && "font-medium")}>{one.title}</span>
          <span className="text-xs text-muted-foreground">{note}</span>
        </span>
      </ShapeCard>
    </WithMenu>
  );

  const keyOf = (group: string) => `${item.id} ${group}`;
  const widen = (group: string) => {
    if (across) held.current = centresIn(view.current!).get(item.id)!.y;
    setWider((current) => ({ ...current, [keyOf(group)]: true }));
  };
  const more = (group: string, left: number, className?: string) =>
    left > 0 && (
      <Button size="sm" variant="muted" className={cn("max-md:h-11", className)} onClick={() => widen(group)}>
        {left} more
      </Button>
    );

  /** One step up or down: its name stands on the line that leads to it, and its cards are in rows further out. */
  const tier = (side: Side, step: "first" | "second", count: number, left: number, rows: React.ReactNode[], none?: string) => {
    const title = titles[side][step];
    const [down, group] = [side === "below", step === "first" ? side : `${side}-second`];
    return (
      <section
        key={group}
        aria-label={title}
        className={cn(
          "flex min-w-0 flex-col gap-2 @3xl:col-span-3 @3xl:grid @3xl:grid-cols-[1fr_auto_auto_1fr] @3xl:items-center @3xl:gap-x-0 @3xl:gap-y-step-6",
          down ? "@3xl:pt-step-5" : "@3xl:pb-step-5",
          { above: "@3xl:row-start-2", "above-second": "@3xl:row-start-1", below: "@3xl:row-start-4", "below-second": "@3xl:row-start-5" }[group],
        )}
      >
        {/* It stands on a piece of the ground, so no line runs through its words. */}
        <h3 data-focus-side={`${group}-label`} className={cn("text-sm font-medium text-balance @3xl:relative @3xl:col-start-2 @3xl:bg-graph-board @3xl:px-step-2 @3xl:py-step-1", down ? "@3xl:row-start-1" : "@3xl:row-start-2")}>
          {title} {count > 0 && <span className="font-normal text-muted-foreground tabular-nums">{count}</span>}
        </h3>
        <div className={cn("flex flex-col gap-3 @3xl:col-span-4 @3xl:col-start-1", down ? "@3xl:row-start-2" : "@3xl:row-start-1")}>
          {rows.length > 0 ? rows : <p className="text-sm text-pretty text-muted-foreground @3xl:text-center">{none}</p>}
        </div>
        {more(group, left, cn("self-start @3xl:relative @3xl:col-start-3 @3xl:bg-graph-board", down ? "@3xl:row-start-1" : "@3xl:row-start-2"))}
      </section>
    );
  };

  const row = (key: string, name: string, cards: React.ReactNode[]) =>
    cards.length > 0 && (
      <ul key={key} aria-label={name} className="flex flex-col gap-3 @3xl:-mx-1.5 @3xl:flex-row @3xl:gap-x-0 @3xl:flex-wrap @3xl:justify-center">
        {cards}
      </ul>
    );
  const inRow = (one: PlacedItem, content: React.ReactNode) => (
    <li key={one.id} className="@3xl:w-(--card-share) @3xl:px-1.5">
      {content}
    </li>
  );

  const room = across || shownFirst;
  const chainOn = (side: Side, { first, second }: Chain) => {
    const none = noneOf(item, side);
    if (!first.length && !none) return [];
    const kept = new Set(first.slice(0, room));
    const hung = wider[keyOf(`${side}-second`)] ? [...second] : second.filter(({ from }) => from.some((one) => kept.has(one))).slice(0, room);
    // Nothing further on is shown without a card it hangs from.
    const needed = new Set(hung.filter(({ from }) => !from.some((one) => kept.has(one))).map(({ from }) => from[0]));
    const rest = first.filter((one) => !kept.has(one) && (wider[keyOf(side)] || needed.has(one)));
    const rows = [[...kept], rest].map((list, at) => row(String(at), titles[side].first, list.map((one) => inRow(one, card(one, side))))).filter(Boolean);
    // The row that others hang from stays next to them, and the rest open on its other side.
    if (across && (side === "below") === second.length > 0) rows.reverse();
    const steps = [tier(side, "first", first.length, first.length - kept.size - rest.length, rows, none ?? undefined)];
    if (second.length > 0) {
      // Each stands as near as it can to what it hangs from, so fewer lines cross.
      const order = [...kept, ...rest];
      const middleOf = ({ from }: Hung) => {
        const spots = from.map((one) => order.indexOf(one)).filter((at) => at >= 0);
        return spots.reduce((sum, at) => sum + at, 0) / spots.length;
      };
      const cards = hung.sort((a, b) => middleOf(a) - middleOf(b)).map((one) => inRow(one.item, card(one.item, `${side}-second`, hungNote(one), true)));
      steps.push(tier(side, "second", second.length, second.length - hung.length, [row("second", titles[side].second, cards)]));
    }
    return side === "above" ? steps.reverse() : steps;
  };

  const aside = (group: "beside" | "close", name: string, cards: { item: PlacedItem; note?: string }[]) => {
    if (!cards.length) return null;
    const shown = wider[keyOf(group)] ? cards : cards.slice(0, shownFirst);
    return (
      <section aria-label={name} className={cn("flex min-w-0 flex-col gap-2 @3xl:row-start-3", group === "beside" ? "@3xl:col-start-1" : "@3xl:col-start-3")}>
        <h3 className="text-sm font-medium text-balance">
          {name} <span className="font-normal text-muted-foreground tabular-nums">{cards.length}</span>
        </h3>
        <ul aria-label={name} className="flex flex-col gap-3">
          {shown.map(({ item: one, note }) => (
            <li key={one.id}>{card(one, group, note, group === "close")}</li>
          ))}
        </ul>
        {more(group, cards.length - shown.length, "self-start")}
      </section>
    );
  };

  return (
    <section ref={view} aria-label={`Focus on ${item.title}`} data-focus-view className="absolute inset-0 z-20 overflow-y-auto bg-graph-board [overflow-anchor:none]">
      <div className="sticky top-0 z-10 flex bg-graph-board p-3">
        <Button ref={back} variant="outline" onClick={onBack}>
          <ArrowLeftIcon data-icon="inline-start" aria-hidden="true" />
          Back to the graph
          <Kbd className="max-md:hidden">Esc</Kbd>
        </Button>
      </div>
      <div className="@container mx-auto flex min-h-[calc(100%-3.5rem)] w-full max-w-screen-2xl flex-col px-step-4 pb-step-7 md:justify-center md:px-8">
        <div
          ref={board}
          style={{ "--card-share": `${100 / room}%` } as React.CSSProperties}
          className="relative grid gap-8 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)] @3xl:items-center @3xl:gap-x-step-7 @3xl:gap-y-0 @3xl:[--focus-lines:1]"
        >
          {lines && (
            <svg
              aria-hidden="true"
              width={lines.width}
              height={lines.height}
              className="pointer-events-none absolute start-0 top-0 fill-none motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in"
            >
              <path d={lines.far} strokeWidth="1.25" strokeLinecap="round" className="stroke-graph-line opacity-60" />
              <path d={lines.near} strokeWidth="1.25" strokeLinecap="round" className="stroke-graph-line" />
            </svg>
          )}
          {chainOn("above", above)}
          <article
            data-focus-item={item.id}
            data-focus-side="middle"
            aria-labelledby="focus-title"
            className="relative flex flex-col gap-step-3 rounded-xl border border-graph-line bg-card p-step-5 text-card-foreground @3xl:col-start-2 @3xl:row-start-3"
          >
            <KindLine item={item} />
            <h2 id="focus-title" className="line-clamp-6 text-xl leading-snug font-semibold tracking-tight text-balance wrap-anywhere">
              {item.title}
            </h2>
            {item.tagIds.length > 0 && (
              <ul aria-label="Tags" className="flex flex-wrap gap-1">
                {tags
                  .filter((tag) => item.tagIds.includes(tag.id))
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map(({ id, name }) => (
                    <li key={id}>
                      <Badge variant="outline">#{name}</Badge>
                    </li>
                  ))}
              </ul>
            )}
            <Link href={item.href} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "mt-step-2 self-start")}>
              Open
            </Link>
          </article>
          {chainOn("below", below)}
          {aside("beside", "Linked to it", beside.map((one) => ({ item: one })))}
          {aside("close", "Close to it, not in it", close.map((one) => ({ item: one.item, note: `Through ${one.through} of its links` })))}
        </div>
      </div>
    </section>
  );
}
