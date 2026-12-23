"use client";

import "@xyflow/react/style.css";

import { ReactFlow, ReactFlowProvider, useOnViewportChange, useReactFlow, type Viewport, ViewportPortal } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { type Filter, type GraphTag, passes, type PlacedItem } from "@/lib/graph/graph";
import { headingsOf, lane } from "@/lib/graph/layout";
import { cn } from "@/lib/utils";

import { BoardHeading, BoardItems, Connectors } from "./board-items";
import { FocusView } from "./focus-view";
import { ItemCard, ShowMenu, TagPill, ZoomPill } from "./map-panels";
import { MapSearch } from "./map-search";

// The curve and times of the motion skills: a flight across the board eases in
// and out, since it moves what is already there; a step of the zoom is short.
const flight = 520;
const step = 220;
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 4;
export const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// What can be read at each zoom. Far out the objects are blank and a few
// sources and essays are named over them; from `mid` every object carries its
// title; from `fine` its small print; from `close` a sticky shows how it starts.
const mid = 0.68;
const fine = 0.92;
const close = 1.3;
const closest = 2.5;
type Level = "far" | "mid" | "close";
const levelOf = (zoom: number): Level => (zoom < mid ? "far" : zoom < close ? "mid" : "close");

const phone = 640;
// The size of a name read from far out, whatever the zoom.
const nameSize = 11.5;
const cardWidth = 288;
// The most of a phone's screen the card at its foot takes.
const dockedRoom = 330;

type Box = { left: number; top: number; right: number; bottom: number };
const meet = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Everything an item lights up: what it is linked to and, for a source, the essays its primitives are in. */
function litBy(item: PlacedItem): Set<string> {
  const lit = new Set([item.id, ...item.near.map((one) => one.id)]);
  if (item.shape === "source") for (const primitive of item.primitives) for (const essay of primitive.essays) lit.add(essay.id);
  return lit;
}

/** The lines drawn for an item. A primitive sits under its source, which needs no line; a source's lines run from its primitives to their essays. */
function linksOf(item: PlacedItem): [PlacedItem, PlacedItem][] {
  if (item.shape !== "source") return item.near.filter((one) => one.id !== item.sourceId).map((one) => [item, one]);
  return item.near.flatMap((one): [PlacedItem, PlacedItem][] => (one.sourceId === item.id ? one.essays.map((essay) => [one, essay]) : [[item, one]]));
}

/** The board with everything over it. React Flow is the camera; the objects are the page's own. */
export function GraphMap(props: { items: PlacedItem[]; tags: GraphTag[] }) {
  return (
    <ReactFlowProvider>
      <Board {...props} />
    </ReactFlowProvider>
  );
}

function Board({ items, tags }: { items: PlacedItem[]; tags: GraphTag[] }) {
  const { setViewport } = useReactFlow();
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const headings = useMemo(() => headingsOf(items), [items]);
  // The sources and essays that can be named from far out, the most linked first.
  const named = useMemo(() => items.filter((item) => item.shape === "essay" || (item.shape === "source" && item.primitives.length > 0)).sort((a, b) => b.near.length - a.near.length), [items]);
  const extent = useMemo(() => {
    const [left, top] = [Math.min(...items.map((item) => item.x)), Math.min(...items.map((item) => item.y)) - lane - 70];
    const [right, bottom] = [Math.max(...items.map((item) => item.x + item.width)), Math.max(...items.map((item) => item.y + item.height))];
    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  }, [items]);

  const [pickedId, setPicked] = useState<string | null>(null);
  const [hoveredId, setHovered] = useState<string | null>(null);
  const [focusedId, setFocused] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("everything");
  const [tagId, setTag] = useState<string | null>(null);
  const [level, setLevel] = useState<Level>("far");
  const [names, setNames] = useState<ReadonlySet<string>>(new Set());
  const [narrow, setNarrow] = useState(false);
  // The board arrives with React Flow's viewport, after the first draw: `ready` says when.
  const board = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const setBoard = useCallback((element: HTMLDivElement | null) => {
    board.current = element;
    setReady(Boolean(element));
  }, []);
  const picked = (pickedId && byId.get(pickedId)) || null;
  const hovered = (hoveredId && byId.get(hoveredId)) || null;
  const focused = (focusedId && byId.get(focusedId)) || null;
  const tag = tags.find((one) => one.id === tagId) ?? null;
  // What is pointed at shows its links; one linked to nothing has none to show.
  const active = hovered && hovered.near.length ? hovered : picked;

  const frame = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const camera = useRef<Viewport | null>(null);
  const size = useRef({ width: 0, height: 0 });
  const widths = useRef(new Map<string, number>());
  const namedAt = useRef(0);
  const focusCard = useRef(false);
  const hoverTimer = useRef(0);

  /** The names that fit at a zoom: each over its own item, none touching another name or an object. */
  const fitNames = useCallback(
    (zoom: number) => {
      const taken: Box[] = [
        ...items.map((item) => ({
          left: item.x,
          top: item.y,
          right: item.x + item.width,
          bottom: item.y + item.height,
        })),
        ...headings.map(({ x, y, text, sub }) => {
          const tall = sub ? Math.max(17, 12 / zoom) : Math.max(26, 13.5 / zoom);
          return {
            left: x,
            top: y - tall,
            right: x + (text.length + 6) * tall * 0.6,
            bottom: y,
          };
        }),
      ];
      const shown = new Set<string>();
      for (const item of named) {
        const wide = widths.current.get(item.id);
        if (!wide) continue;
        const box = {
          left: item.x,
          right: item.x + (wide + 14) / zoom,
          bottom: item.y - 8,
          top: item.y - 8 - (nameSize * 1.3) / zoom,
        };
        if (box.right > extent.right || taken.some((other) => meet(box, other))) continue;
        taken.push(box);
        shown.add(item.id);
      }
      namedAt.current = zoom;
      setNames((was) => (was.size === shown.size && [...shown].every((id) => was.has(id)) ? was : shown));
    },
    [items, headings, named, extent],
  );

  const look = useCallback(
    (to: Viewport) => {
      camera.current = to;
      setLevel(levelOf(to.zoom));
      if (to.zoom < mid && Math.abs(Math.log(to.zoom / (namedAt.current || 1))) > 0.03) fitNames(to.zoom);
      const on = board.current;
      if (!on) return;
      on.dataset.zoom = levelOf(to.zoom);
      on.toggleAttribute("data-fine", to.zoom >= fine);
      on.style.setProperty("--inv", String(1 / to.zoom));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ready` runs it again once the board is there
    [ready, fitNames],
  );
  // The board moving under a still pointer is not the pointer resting on an item.
  const startMove = useCallback(() => {
    window.clearTimeout(hoverTimer.current);
    setHovered(null);
  }, []);
  useOnViewportChange({ onStart: startMove, onChange: look });
  useEffect(() => {
    if (camera.current) look(camera.current);
  }, [look]);

  // Names are measured in the page's own type, again if it arrives late.
  useEffect(() => {
    let gone = false;
    const measure = () => {
      const pen = document.createElement("canvas").getContext("2d");
      if (gone || !pen || !frame.current) return;
      pen.font = `500 ${nameSize}px ${getComputedStyle(frame.current).fontFamily}`;
      widths.current = new Map(named.map((item) => [item.id, pen.measureText(item.title).width]));
      if (camera.current) fitNames(camera.current.zoom);
    };
    measure();
    void document.fonts.ready.then(measure);
    return () => {
      gone = true;
    };
  }, [named, fitNames]);

  /** The camera that shows the whole board between the panels. A phone opens on its top corner, big enough to make the blocks out. */
  const whole = useCallback((): Viewport => {
    const { width, height } = size.current;
    const room = width < phone ? { x: 12, top: 88, bottom: 84 } : { x: 36, top: 76, bottom: 44 };
    const fit = Math.min(1, (width - 2 * room.x) / extent.width, (height - room.top - room.bottom) / extent.height);
    if (width < phone && fit < 0.11)
      return {
        zoom: 0.11,
        x: room.x - extent.left * 0.11,
        y: room.top - extent.top * 0.11,
      };
    return {
      zoom: fit,
      x: room.x + (width - 2 * room.x - extent.width * fit) / 2 - extent.left * fit,
      y: room.top + (height - room.top - room.bottom - extent.height * fit) / 2 - extent.top * fit,
    };
  }, [extent]);
  const go = useCallback(
    (to: Viewport, duration = flight) => {
      void setViewport(
        to,
        isStill()
          ? undefined
          : {
              duration,
              ease: duration === flight ? easeInOut : easeOut,
              interpolate: "smooth",
            },
      );
    },
    [setViewport],
  );

  useEffect(() => {
    const area = frame.current!;
    const measure = () => {
      const { width, height } = area.getBoundingClientRect();
      // Hidden, as when the writer has gone to another page, it keeps the size it had.
      if (!width || !height) return;
      size.current = { width, height };
      setNarrow(width < phone);
      // Again each time the page comes back: React Flow has gone back to its start.
      camera.current ??= whole();
      void setViewport(camera.current);
      look(camera.current);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [whole, setViewport, look]);

  // Fading and the ring round what is picked are set on the objects themselves, so none is drawn again.
  useEffect(() => {
    if (!ready || !board.current) return;
    const lit = active && !focused ? litBy(active) : null;
    for (const element of board.current.querySelectorAll<HTMLElement>("[data-id], [data-of]")) {
      const item = byId.get(element.dataset.id ?? element.dataset.of ?? "");
      if (!item) continue;
      const bright = lit ? lit.has(item.id) : passes(filter, item) && (!tagId || item.tagIds.includes(tagId));
      element.toggleAttribute("data-faded", !bright);
      if (element.dataset.id) element.toggleAttribute("data-picked", item.id === pickedId);
    }
  }, [ready, byId, active, focused, filter, tagId, pickedId, names, level]);

  /** Picks an item. If it is out of view or under a panel, the board moves just enough to show it. */
  const pick = useCallback(
    (item: PlacedItem, to: Viewport = camera.current!, duration = step) => {
      const { width, height } = size.current;
      const docked = width < phone;
      const room = {
        left: 16,
        top: 68,
        right: docked ? 16 : cardWidth + 32,
        bottom: docked ? dockedRoom : 16,
      };
      const [left, top] = [item.x * to.zoom + to.x, item.y * to.zoom + to.y];
      const [right, bottom] = [left + item.width * to.zoom, top + item.height * to.zoom];
      const within = (from: number, till: number, least: number, most: number) =>
        till - from > most - least ? (least + most - from - till) / 2 : from < least ? least - from : till > most ? most - till : 0;
      const [dx, dy] = [within(left, right, room.left, width - room.right), within(top, bottom, room.top, height - room.bottom)];
      setPicked(item.id);
      setHovered(null);
      if (to !== camera.current || dx || dy) go({ zoom: to.zoom, x: to.x + dx, y: to.y + dy }, duration);
    },
    [go],
  );

  /** Search takes the board to an item, close enough to read it and what is round it. */
  function fly(item: PlacedItem) {
    const { width, height } = size.current;
    const zoom = Math.max(camera.current!.zoom, 1);
    setFocused(null);
    focusCard.current = true;
    pick(
      item,
      {
        zoom,
        x: width / 2 - (item.x + item.width / 2) * zoom,
        y: height / 2 - (item.y + item.height / 2) * zoom,
      },
      flight,
    );
  }
  // The card is on the page, new or back from the focus view: the cursor goes to it.
  useEffect(() => {
    if (!focusCard.current || !pickedId || focusedId) return;
    focusCard.current = false;
    card.current?.focus({ preventScroll: true });
  }, [pickedId, focusedId]);

  const zoomBy = useCallback(
    (by: number) => {
      const { width, height } = size.current;
      const { x, y, zoom } = camera.current!;
      const next = Math.min(closest, Math.max(whole().zoom * 0.8, zoom * by));
      go(
        {
          zoom: next,
          x: width / 2 - ((width / 2 - x) / zoom) * next,
          y: height / 2 - ((height / 2 - y) / zoom) * next,
        },
        step,
      );
    },
    [go, whole],
  );

  // Escape goes back one step: out of the focus view, then off the item picked, then off the tag.
  const backToBoard = useCallback(() => {
    focusCard.current = true;
    setFocused(null);
  }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isEditable(event.target)) return;
      // Not while the page is kept, hidden, behind another, nor under a dialog.
      if (!frame.current?.offsetParent || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      if (focusedId) return backToBoard();
      if (pickedId) setPicked(null);
      else if (tagId) setTag(null);
      else return;
      frame.current.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [focusedId, pickedId, tagId, backToBoard]);

  function press(event: React.KeyboardEvent) {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
    const pan = {
      ArrowLeft: [120, 0],
      ArrowRight: [-120, 0],
      ArrowUp: [0, 120],
      ArrowDown: [0, -120],
    }[event.key];
    const { x, y, zoom } = camera.current!;
    if (pan) void setViewport({ zoom, x: x + pan[0], y: y + pan[1] });
    else if (event.key === "+" || event.key === "=") zoomBy(1.5);
    else if (event.key === "-") zoomBy(1 / 1.5);
    else return;
    event.preventDefault();
  }

  const itemAt = (target: EventTarget) => byId.get((target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id ?? "") ?? null;
  // A pointer crossing the board lights nothing; one that rests on an item does.
  function point(event: React.PointerEvent) {
    if (event.pointerType !== "mouse") return;
    const item = event.type === "pointerover" && !event.buttons ? itemAt(event.target) : null;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(item?.id ?? null), item ? 160 : 60);
  }
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const control = narrow ? "tap" : "sm";
  const reach = 1600;
  return (
    <div
      ref={frame}
      tabIndex={0}
      role="group"
      aria-label="Board of your sources, primitives and atomic essays. Arrow keys move it, plus and minus zoom, and F finds an item."
      onKeyDown={press}
      data-map
      className="absolute inset-0 overflow-hidden bg-board outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <ReactFlow
        className="[--xy-attribution-background-color:transparent] [--xy-background-color:transparent]"
        minZoom={0.02}
        maxZoom={closest}
        translateExtent={[
          [extent.left - reach, extent.top - reach],
          [extent.right + reach, extent.bottom + reach],
        ]}
        onPaneClick={() => setPicked(null)}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        panActivationKeyCode={null}
        zoomActivationKeyCode={null}
        attributionPosition="bottom-left"
      >
        <ViewportPortal>
          <div
            ref={setBoard}
            inert={focused !== null}
            className={cn("group/board transition-opacity duration-200", focused && "opacity-0")}
            onClick={(event) => {
              const item = itemAt(event.target);
              if (item) pick(item);
            }}
            onPointerOver={point}
            onPointerOut={point}
          >
            {headings.map((heading) => (
              <BoardHeading key={heading.key} heading={heading} />
            ))}
            {level === "far" &&
              named.map(
                (item) =>
                  names.has(item.id) && (
                    <p
                      key={item.id}
                      data-of={item.id}
                      style={{ left: item.x, top: item.y - 8 }}
                      className="absolute -translate-y-full text-[length:calc(11.5px*var(--inv))] leading-[1.3] font-medium whitespace-nowrap transition-opacity duration-150 data-faded:opacity-20"
                    >
                      {item.title}
                    </p>
                  ),
              )}
            <BoardItems items={items} />
            {active && !focused && <Connectors key={active.id} links={linksOf(active)} />}
            {hovered && level === "far" && (
              <p
                style={{ left: hovered.x + hovered.width / 2, top: hovered.y }}
                className="pointer-events-none absolute z-3 max-w-[22em] -translate-x-1/2 -translate-y-[calc(100%+0.6em)] rounded-[0.6em] bg-foreground px-[0.75em] py-[0.45em] text-[length:calc(12px*var(--inv))] leading-[1.35] font-medium text-background shadow-md"
              >
                <span className="block w-max max-w-full">{hovered.title}</span>
                <span className="block font-normal opacity-70">{hovered.label}</span>
              </p>
            )}
          </div>
        </ViewportPortal>
      </ReactFlow>

      <div inert={focused !== null} className={cn("pointer-events-none absolute inset-0 transition-opacity duration-200", focused && "opacity-0")}>
        <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2">
          <MapSearch items={items} tags={tags} onPick={fly} onTag={(one) => setTag(one.id)} />
          <ShowMenu items={items} filter={filter} onFilter={setFilter} size={control} />
          {tag && <TagPill tag={tag} count={items.filter((item) => item.tagIds.includes(tag.id)).length} onClear={() => setTag(null)} size={control} />}
        </div>
        <div className={cn("absolute end-3", narrow ? "bottom-6" : "bottom-3")}>
          <ZoomPill onZoom={zoomBy} onFit={() => go(whole())} size={control} />
        </div>
        {picked && (
          <ItemCard
            ref={card}
            item={picked}
            tags={tags.filter((one) => picked.tagIds.includes(one.id)).sort((a, b) => a.name.localeCompare(b.name))}
            size={control}
            onTag={(one) => setTag(one.id)}
            onFocus={() => setFocused(picked.id)}
            onClose={() => setPicked(null)}
            // On a phone it sits at the foot of the screen, by the thumb.
            className={narrow ? "absolute inset-x-2 bottom-6 z-10" : "absolute end-3 top-3 z-10 w-72"}
          />
        )}
      </div>

      {focused && (
        <FocusView
          item={focused}
          tags={tags}
          onFocus={(item) => setFocused(item.id)}
          onBack={backToBoard}
          spotOf={(item) => {
            const { x, y, zoom } = camera.current!;
            return {
              x: (item.x + item.width / 2) * zoom + x,
              y: (item.y + item.height / 2) * zoom + y,
            };
          }}
        />
      )}
    </div>
  );
}
