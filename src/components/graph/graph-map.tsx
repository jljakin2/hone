"use client";

import "@xyflow/react/style.css";

import { ReactFlow, ReactFlowProvider, useOnViewportChange, useReactFlow } from "@xyflow/react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import type { Filter, GraphTag, PlacedItem } from "@/lib/graph/graph";
import { closest, type Level, levels, levelZoom, type Rect, stepStart } from "@/lib/graph/labels";
import { surveyLand } from "@/lib/graph/land";
import { cn } from "@/lib/utils";

import type { Camera } from "./draw";
import { FocusView } from "./focus-view";
import { useLook } from "./look";
import { atlas } from "./look-atlas";
import { canvas as board } from "./look-canvas";
import { crisp } from "./look-crisp";
import { ItemCard, MapBar, MapFilters, MapLegend, MapWays, MiniMap, panelClass } from "./map-panels";
import { MapSearch } from "./map-search";
import { isStill, MapView } from "./map-view";

// The curve and times of the motion skills: a flight across the map eases in
// and out, since it moves what is already there; a step of the zoom is short.
const flight = 520;
const step = 220;
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 4;

// The room the panels take round the map when all of it is in view.
const edges = (width: number, rail: number) => (width < phone ? { left: 16, right: 16, top: 150, bottom: 92 } : { left: rail || 56, right: rail ? 40 : 56, top: 72, bottom: 40 });

const drawings = { 1: atlas, 2: board, 3: crisp };

const phone = 640;
const handful = 40;
const cardSize = { width: 288, height: 290 };
// The most of a phone's screen the card at its foot takes.
const dockedRoom = 406;

/** The map with everything over it. React Flow is the camera; the drawing is MapView's. */
export function GraphMap(props: { items: PlacedItem[]; tags: GraphTag[] }) {
  return (
    <ReactFlowProvider>
      <MapScreen {...props} />
    </ReactFlowProvider>
  );
}

function MapScreen({ items, tags }: { items: PlacedItem[]; tags: GraphTag[] }) {
  const { setViewport } = useReactFlow();
  const { resolvedTheme } = useTheme();
  const lookId = useLook();
  const names = useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const tagName = useCallback((id: string) => names.get(id) ?? "", [names]);
  const land = useMemo(() => surveyLand(items, (id) => names.get(id)), [items, names]);

  const tintOf = useCallback((item: PlacedItem) => land.tints[land.regions.findIndex(({ id }) => id === item.regionId)] ?? 0, [land]);

  const [pickedId, setPicked] = useState<string | null>(null);
  const [focusedId, setFocused] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("everything");
  const [level, setLevel] = useState<Level>("topics");
  const [here, setHere] = useState<{ region: string; tag: string | null } | null>(null);
  const [narrow, setNarrow] = useState(false);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const picked = (pickedId && byId.get(pickedId)) || null;
  const focused = (focusedId && byId.get(focusedId)) || null;

  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<MapView | null>(null);
  const camera = useRef<Camera | null>(null);
  const card = useRef<HTMLElement>(null);
  const box = useRef<SVGRectElement>(null);
  // Where the card sits from its item, worked out when it is picked.
  const cardAt = useRef({ x: 0, y: 0 });
  const focusCard = useRef(false);

  const { extent } = land;
  /** The camera that puts a part of the map in the middle of the room between the panels. */
  const framing = useCallback(
    (area: { left: number; top: number; width: number; height: number }, most: number, room = edges(view.current?.width ?? 0, lookId === 2 ? 116 : 0)): Camera => {
      const { width, height } = view.current!;
      const zoom = Math.min(
        most,
        Math.max(80, width - room.left - room.right) / Math.max(area.width + 240, 1),
        Math.max(80, height - room.top - room.bottom) / Math.max(area.height + 160, 1),
      );
      return {
        zoom,
        x: room.left + (width - room.left - room.right) / 2 - (area.left + area.width / 2) * zoom,
        y: room.top + (height - room.top - room.bottom) / 2 - (area.top + area.height / 2) * zoom,
      };
    },
    [lookId],
  );
  // All of the map. A handful of items opens close enough to read; a real vault opens on its topics.
  const whole = useCallback(() => framing(extent, items.length < handful ? 1.2 : stepStart(0) * 0.98), [framing, extent, items]);
  const go = useCallback(
    (to: Camera, duration = flight) => {
      void setViewport(to, isStill() ? undefined : { duration, ease: duration === flight ? easeInOut : easeOut, interpolate: "smooth" });
    },
    [setViewport],
  );
  const goTo = useCallback(
    ({ x, y }: { x: number; y: number }, zoom: number, duration?: number) => {
      const { width, height } = view.current!;
      go({ zoom, x: width / 2 - x * zoom, y: height / 2 - y * zoom }, duration);
    },
    [go],
  );

  // The card stays beside its item as the map moves under it.
  const follow = useCallback(() => {
    if (!card.current || !view.current) return;
    if (!picked || view.current.width < phone) {
      card.current.style.transform = "";
      return;
    }
    const at = view.current.toScreen(picked);
    card.current.style.transform = `translate(${Math.round(at.x + cardAt.current.x)}px, ${Math.round(at.y + cardAt.current.y)}px)`;
  }, [picked]);
  const followRef = useRef(follow);
  useLayoutEffect(() => {
    followRef.current = follow;
    follow();
  }, [follow, narrow]);

  /** Where the panels are over the map; the card too, unless it is about to move. */
  const panelsNow = useCallback((withCard = true): Rect[] => {
    const area = frame.current?.getBoundingClientRect();
    if (!area) return [];
    return [...frame.current!.querySelectorAll<HTMLElement>("[data-map-panel], .react-flow__attribution")]
      .filter((panel) => withCard || panel !== card.current)
      .map((panel) => {
        const { left, top, right, bottom } = panel.getBoundingClientRect();
        return { left: left - area.left, top: top - area.top, right: right - area.left, bottom: bottom - area.top };
      });
  }, []);

  // The drawing, made again only when what is on the map changes.
  useEffect(() => {
    const area = frame.current!;
    const map = new MapView(canvas.current!, items, land, tagName, drawings[lookId]);
    view.current = map;
    map.panels = panelsNow;
    map.onFrame = () => {
      setLevel(map.level);
      setHere((was) => {
        const now = map.level === "topics" ? null : map.here();
        return was?.region === now?.region && was?.tag === now?.tag ? was : now;
      });
      followRef.current();
      if (box.current) {
        const { x, y, zoom } = map.camera;
        for (const [name, value] of Object.entries({ x: -x / zoom, y: -y / zoom, width: map.width / zoom, height: map.height / zoom })) {
          box.current.setAttribute(name, String(value));
        }
      }
    };
    const size = () => {
      const { width, height } = area.getBoundingClientRect();
      // Hidden, as when the writer has gone to another page, it keeps the size it had.
      if (!width || !height) return;
      setNarrow(width < phone);
      map.resize(width, height);
      camera.current ??= whole();
      map.look(camera.current);
    };
    const observer = new ResizeObserver(size);
    observer.observe(area);
    size();
    // Again each time the page comes back: React Flow has gone back to its start.
    if (camera.current) void setViewport(camera.current);
    // Names are measured in Geist, so they are placed again if it arrives late.
    let gone = false;
    void document.fonts.ready.then(() => {
      if (!gone) map.readTheme();
    });
    return () => {
      gone = true;
      observer.disconnect();
      map.destroy();
      view.current = null;
    };
  }, [items, land, tagName, whole, setViewport, panelsNow, lookId]);

  // The theme's class goes on the page just after this runs, so the colours are read a frame later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => view.current?.readTheme());
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme]);
  useEffect(() => {
    view.current?.ask({ selected: focused ? null : picked, filter, quiet: focused !== null });
  }, [picked, filter, focused, items, land, tagName, lookId]);

  const look = useCallback((to: Camera) => {
    camera.current = to;
    view.current?.look(to);
  }, []);
  useOnViewportChange({ onChange: look });

  /**
   * Picks an item and opens its card on the side that covers the fewest of the
   * items linked to it. If the two would not both be in the open, clear of the
   * panels, the map moves just enough.
   */
  const pick = useCallback(
    (item: PlacedItem, to: Camera = camera.current!, duration = step) => {
      const { width, height } = view.current!;
      const spot = (one: { x: number; y: number }) => ({ x: one.x * to.zoom + to.x, y: one.y * to.zoom + to.y });
      const at = spot(item);
      // An atomic essay can be an index card with its title on it.
      const [aside, above] = drawings[lookId].style.cards[item.shape] ? [102, 58] : [28, 28];
      const panels = panelsNow(false);
      const top = 12 + Math.max(0, ...panels.filter((panel) => panel.bottom < height / 3).map((panel) => panel.bottom));
      const low = panels.filter((panel) => panel.top > height / 2);
      const mark = { left: at.x - aside, right: at.x + aside, top: at.y - above, bottom: at.y + above };

      let best = { x: 0, y: 0, dx: 0, dy: 0 };
      let least = Infinity;
      const options =
        width < phone
          ? [{ x: 0, y: 0, docked: true }]
          : [aside, -aside - cardSize.width, -cardSize.width / 2].flatMap((x) =>
              (x === -cardSize.width / 2 ? [above, -above - cardSize.height] : [-40, -cardSize.height / 2, 40 - cardSize.height]).map((y) => ({ x, y, docked: false })),
            );
      for (const { x, y, docked } of options) {
        const own = { left: at.x + x, top: at.y + y, right: at.x + x + cardSize.width, bottom: at.y + y + cardSize.height };
        const both = docked
          ? mark
          : {
              left: Math.min(mark.left, own.left),
              right: Math.max(mark.right, own.right),
              top: Math.min(mark.top, own.top),
              bottom: Math.max(mark.bottom, own.bottom),
            };
        const within = (from: number, till: number, least: number, most: number) => (from < least ? least - from : till > most ? most - till : 0);
        const dx = within(both.left, both.right, 12, width - 12);
        let dy = within(both.top, both.bottom, top, height - (docked ? dockedRoom : 12));
        for (const panel of docked ? [] : low) {
          const across = both.left + dx < panel.right + 12 && both.right + dx > panel.left - 12;
          if (across && both.bottom + dy > panel.top - 12) dy = panel.top - 12 - both.bottom;
        }
        const covers = item.near.filter((one) => {
          const { x: ox, y: oy } = spot(one);
          return ox > own.left - 20 && ox < own.right + 20 && oy > own.top - 20 && oy < own.bottom + 20;
        }).length;
        const cost = covers * 40 + Math.hypot(dx, dy) + (y === -40 ? 0 : 5);
        if (cost < least) {
          least = cost;
          best = { x, y, dx, dy };
        }
      }
      cardAt.current = { x: best.x, y: best.y };
      setPicked(item.id);
      if (to !== camera.current || best.dx || best.dy) go({ zoom: to.zoom, x: to.x + best.dx, y: to.y + best.dy }, duration);
    },
    [go, panelsNow, lookId],
  );

  /** Search takes the map to an item, close enough to read what is round it. */
  function fly(item: PlacedItem) {
    const { width, height } = view.current!;
    const zoom = Math.max(camera.current!.zoom, levelZoom.titles);
    setFocused(null);
    focusCard.current = true;
    pick(item, { zoom, x: width / 2 - item.x * zoom, y: height / 2 - item.y * zoom }, flight);
  }
  useEffect(() => {
    if (!focusCard.current || !pickedId) return;
    focusCard.current = false;
    card.current?.focus({ preventScroll: true });
  }, [pickedId]);

  /** A point, or the nearest ground with items on it if a window this close would open on almost nothing, as a region's name leaves a wide clearing. */
  const busy = useCallback(
    (point: { x: number; y: number }, zoom: number) => {
      const { width, height } = view.current!;
      const [across, down] = [(width / 2 / zoom) * 0.8, (height / 2 / zoom) * 0.6];
      const count = (at: { x: number; y: number }) => items.filter((item) => Math.abs(item.x - at.x) < across && Math.abs(item.y - at.y) < down).length;
      const away = (item: PlacedItem) => Math.hypot(item.x - point.x, item.y - point.y);
      const near = [...items].sort((a, b) => away(a) - away(b)).slice(0, 40);
      const full = Math.min(5, near.length);
      return count(point) >= full ? point : (near.find((item) => count(item) >= full) ?? near[0] ?? point);
    },
    [items],
  );
  const zoomBy = useCallback(
    (by: number) => {
      const { width, height } = view.current!;
      const { x, y, zoom } = camera.current!;
      const next = Math.min(closest, Math.max(whole().zoom * 0.8, zoom * by));
      const middle = { x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom };
      goTo(by > 1 && next >= levelZoom.tags ? busy(middle, next) : middle, next, step);
    },
    [goTo, whole, busy],
  );
  function toLevel(next: Level) {
    if (next === "topics") return go(whole());
    const { width, height } = view.current!;
    const { x, y, zoom } = camera.current!;
    if (picked) return pick(picked, { zoom: levelZoom[next], x: width / 2 - picked.x * levelZoom[next], y: height / 2 - picked.y * levelZoom[next] }, flight);
    goTo(busy({ x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom }, levelZoom[next]), levelZoom[next]);
  }

  // Escape goes back one step: out of the focus view, then off the item picked.
  const backToMap = useCallback(() => {
    focusCard.current = true;
    setFocused(null);
  }, []);
  useEffect(() => {
    // The card is back on the page: the cursor returns to it.
    if (focusedId || !focusCard.current) return;
    focusCard.current = false;
    card.current?.focus({ preventScroll: true });
  }, [focusedId]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isEditable(event.target)) return;
      // Not while the page is kept, hidden, behind another, nor under a dialog.
      if (!frame.current?.offsetParent || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      if (focusedId) backToMap();
      else if (pickedId) {
        setPicked(null);
        frame.current.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [focusedId, pickedId, backToMap]);

  function press(event: React.KeyboardEvent) {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
    const pan = { ArrowLeft: [120, 0], ArrowRight: [-120, 0], ArrowUp: [0, 120], ArrowDown: [0, -120] }[event.key];
    const { x, y, zoom } = camera.current!;
    if (pan) void setViewport({ zoom, x: x + pan[0], y: y + pan[1] });
    else if (event.key === "+" || event.key === "=") zoomBy(1.6);
    else if (event.key === "-") zoomBy(1 / 1.6);
    else return;
    event.preventDefault();
  }

  const pointAt = (event: React.MouseEvent) => {
    const area = frame.current!.getBoundingClientRect();
    return view.current?.hit(event.clientX - area.left, event.clientY - area.top, narrow ? 22 : 12) ?? null;
  };

  function click(event: React.MouseEvent) {
    const hit = pointAt(event);
    if (!hit) return setPicked(null);
    if (hit.type === "item") return pick(hit.item);
    setPicked(null);
    // The name of a place on the map is a way into it.
    if (hit.type === "tag") return goTo(hit.spot, Math.max(levelZoom.titles, camera.current!.zoom));
    const own = land.regions[hit.region].items;
    const [xs, ys] = [own.map((item) => item.x), own.map((item) => item.y)];
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    go(framing({ left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }, levelZoom.titles));
  }

  function point(event: React.MouseEvent) {
    const hit = event.buttons ? null : pointAt(event);
    (event.currentTarget as HTMLElement).style.cursor = hit ? "pointer" : "";
    view.current?.ask({ hovered: hit?.type === "item" ? hit.item : null });
  }

  const miniMap = level !== "topics" && !narrow;
  // A panel may have come, gone or changed size: a frame moves the names clear of it.
  useEffect(() => {
    if (camera.current) view.current?.look(camera.current);
  });

  const reach = 1200;
  return (
    <div
      ref={frame}
      tabIndex={0}
      role="group"
      aria-label="Map of your sources, primitives and atomic essays. Arrow keys move it, plus and minus zoom, and F finds an item."
      onKeyDown={press}
      data-map
      className="absolute inset-0 overflow-hidden bg-(--map-ground) outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      <ReactFlow
        className="[--xy-attribution-background-color:transparent] [--xy-background-color:transparent] data-[look=3]:[&_[class*=attribution]]:-translate-x-66"
        data-look={narrow ? undefined : lookId}
        minZoom={0.03}
        maxZoom={closest}
        translateExtent={[
          [extent.left - reach, extent.top - reach],
          [extent.right + reach, extent.bottom + reach],
        ]}
        onPaneClick={click}
        onPaneMouseMove={point}
        onPaneMouseLeave={() => view.current?.ask({ hovered: null })}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        panActivationKeyCode={null}
        zoomActivationKeyCode={null}
        attributionPosition={narrow ? "bottom-center" : lookId === 3 ? "bottom-right" : lookId === 2 ? "bottom-left" : "bottom-center"}
      />

      <div inert={focused !== null} className={cn("pointer-events-none absolute inset-0 transition-opacity duration-200", focused && "opacity-0")}>
        <MapBar
          search={<MapSearch items={items} tagName={tagName} onPick={fly} />}
          here={here}
          filters={<MapFilters items={items} filter={filter} onFilter={setFilter} size={narrow ? "tap" : "sm"} />}
        />
        {here && narrow && (
          <p data-map-panel className={cn(panelClass, "absolute start-3 top-29 max-w-64 truncate rounded-lg px-2.5 py-1 text-sm")}>
            <span className={here.tag ? "text-(--map-quiet)" : "font-medium"}>{here.region}</span>
            {here.tag && (
              <>
                <span className="text-(--map-quiet)"> / </span>
                <span className="font-medium">{here.tag}</span>
              </>
            )}
          </p>
        )}
        <div className={cn("absolute start-3", lookId === 2 && !narrow ? "top-1/2 -translate-y-1/2" : narrow ? "bottom-6" : "bottom-3")}>
          <MapLegend items={items} folded={narrow} />
        </div>
        <div className={cn("absolute end-3", narrow ? "bottom-6" : "bottom-3")}>
          <MapWays levels={items.length < handful ? levels.slice(1) : levels} level={level} onLevel={toLevel} onZoom={zoomBy} size={narrow ? "tap" : "sm"}>
            {miniMap && <MiniMap land={land} boxRef={box} onGo={(at) => goTo(at, camera.current!.zoom, step)} />}
          </MapWays>
        </div>
        {picked && (
          <ItemCard
            ref={card}
            item={picked}
            tagName={tagName}
            tint={tintOf(picked)}
            size={narrow ? "tap" : "sm"}
            onFocus={() => setFocused(picked.id)}
            onClose={() => setPicked(null)}
            // On a phone it sits at the foot of the screen, by the thumb.
            className={narrow ? "absolute inset-x-2 bottom-6" : "absolute start-0 top-0 w-72"}
          />
        )}
      </div>

      {focused && (
        <FocusView tintOf={tintOf} item={focused} tagName={tagName} onFocus={(item) => setFocused(item.id)} onBack={backToMap} spotOf={(item) => view.current!.toScreen(item)} />
      )}
    </div>
  );
}
