"use client";

import "@xyflow/react/style.css";

import { ReactFlow, ReactFlowProvider, useOnViewportChange, useReactFlow, type Viewport } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { byWeight, type Filter, filterLabels, type GraphTag, type Layer, layerOf, passes, type PlacedItem } from "@/lib/graph/graph";
import { pitch } from "@/lib/graph/layout";
import { alone, buildLevels, type Cluster, type Level, levelAt, strengthOf, stride } from "@/lib/graph/levels";
import { breakTitle, fitNames, nameSize, type Stroke, type Words } from "@/lib/graph/names";
import { cn } from "@/lib/utils";

import { draw, type DrawnName, type Paint, readPaint, sizeOf } from "./draw";
import { FocusView } from "./focus-view";
import { FilterPill, ItemCard, LayersMenu, ZoomPill } from "./map-panels";
import { MapSearch } from "./map-search";

// The curve and times of the motion skills: a flight across the graph eases in
// and out, since it moves what is already there; a step of the zoom, a cluster
// splitting and a fade are short and ease out.
const flight = 520;
const step = 220;
const splitTime = 260;
const fadeTime = 140;
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 4;
export const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const closest = 2.5;
const furthest = 0.05;
/** Search flies in at least this close: every node alone, the titles round it readable. */
const reading = 1.3;
/** How many titles a level shows from far off: a few place names, not a list. Close in, as many as fit. */
const namesAt = (level: number) => (level ? Math.max(8, 44 - 9 * level) : Infinity);

const phone = 640;
const cardWidth = 288;
// The most of a phone's screen the card at its foot takes.
const dockedRoom = 330;

/** What is pointed at or picked, and what it lights up: itself, what it is linked to, and the lines between. */
type Light = {
  lit: Uint8Array;
  pairs: [number, number][];
  lines: Map<Level, Set<number>>;
};

function lightOf(target: PlacedItem | Cluster, size: number): Light {
  const lit = new Uint8Array(size);
  const pairs: [number, number][] = [];
  const tie = (a: PlacedItem, b: PlacedItem) => {
    lit[a.index] = lit[b.index] = 1;
    pairs.push([a.index, b.index]);
  };
  for (const item of "items" in target ? target.items : [target]) {
    lit[item.index] = 1;
    for (const other of item.near) tie(item, other);
    // A source also shows where its primitives went: the atomic essays that use them.
    if (item.shape === "source" && !("items" in target)) for (const primitive of item.primitives) for (const essay of primitive.essays) tie(primitive, essay);
  }
  return { lit, pairs, lines: new Map() };
}

/** The lines of a level that a light keeps at full strength: keys of `a * clusters + b`. */
function litLines(light: Light, level: Level): Set<number> {
  let lines = light.lines.get(level);
  if (!lines) {
    lines = new Set();
    for (const [i, j] of light.pairs) {
      const [a, b] = [level.of[i], level.of[j]];
      if (a >= 0 && b >= 0 && a !== b) lines.add(Math.min(a, b) * level.clusters.length + Math.max(a, b));
    }
    light.lines.set(level, lines);
  }
  return lines;
}

/** The graph with everything over it. React Flow is the camera; the graph is drawn on a canvas under it. */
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

  const [pickedId, setPicked] = useState<string | null>(null);
  const [focusedId, setFocused] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [tagId, setTag] = useState<string | null>(null);
  const [off, setOff] = useState<ReadonlySet<Layer>>(new Set());
  const [narrow, setNarrow] = useState(false);
  // A layer switched off takes what was picked from it too.
  const picked = (pickedId && byId.get(pickedId)) || null;
  const pickedShown = picked && !off.has(layerOf(picked)) ? picked : null;
  const focused = (focusedId && byId.get(focusedId)) || null;
  const tag = tags.find((one) => one.id === tagId) ?? null;

  const levels = useMemo(
    () =>
      buildLevels(
        items.filter((item) => !off.has(layerOf(item))),
        items.length,
        furthest,
      ),
    [items, off],
  );
  const extent = useMemo(() => {
    const [left, top] = [Math.min(...items.map((item) => item.x - item.r)), Math.min(...items.map((item) => item.y - item.r)) - 40];
    const [right, bottom] = [Math.max(...items.map((item) => item.x + item.r)), Math.max(...items.map((item) => item.y + item.r)) + 24];
    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  }, [items]);
  // What a tag or a filter keeps at full strength, by item number.
  const bright = useMemo(
    () => (filter || tagId ? Uint8Array.from(items, (item) => Number((!filter || passes(filter, item)) && (!tagId || item.tagIds.includes(tagId)))) : null),
    [items, filter, tagId],
  );
  // The field of what is linked to nothing says what it is, once, over its corner.
  const caption = useMemo(() => {
    const loose = items.filter((item) => !item.near.length);
    // Where the field is does not change with the layers; with none of it switched on there is nothing to name.
    if (!levels[0].clusters.some((cluster) => cluster.loose)) return null;
    const xs = loose.flatMap((item) => [item.x - pitch[item.shape] / 2, item.x + pitch[item.shape] / 2]);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: Math.min(...loose.map((item) => item.y - pitch[item.shape] / 2)) - 14, text: filterLabels.unlinked };
  }, [items, levels]);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const camera = useRef<Viewport | null>(null);
  const size = useRef({ width: 0, height: 0 });
  const focusCard = useRef(false);
  // What the drawing keeps between frames. None of it is the page's state: it changes many times a second.
  const scene = useRef({
    paint: null as Paint | null,
    request: 0,
    last: 0,
    levels: null as Level[] | null,
    from: 0,
    to: 0,
    since: 0,
    hovered: null as Cluster | null,
    light: null as Light | null,
    shownLight: null as Light | null,
    dim: 0,
    words: new Map<string, Words>(),
    names: new Map<string, DrawnName & { on: boolean }>(),
    named: "",
    namedZoom: 0,
    whole: 1,
    covers: [] as [number, number, number, number][],
  });
  const live = useRef({ levels, bright, caption, picked: pickedShown });

  const painter = useRef<FrameRequestCallback>(() => {});
  useEffect(() => {
    function paintFrame(now: number) {
      const state = scene.current;
      state.request = 0;
      const [pen, view, paint] = [canvas.current?.getContext("2d"), camera.current, state.paint];
      const { levels, bright, caption, picked } = live.current;
      if (!pen || !view || !paint || !size.current.width) return;
      const still = isStill();
      const passed = Math.min(64, now - (state.last || now));
      state.last = now;
      let again = false;

      // Crossing into another level, its clusters split or merge over a moment.
      const target = levelAt(levels, view.zoom);
      if (state.levels !== levels) [state.levels, state.from, state.to] = [levels, target, target];
      if (target !== state.to) [state.from, state.to, state.since] = [still ? target : state.to, target, now];
      let [level, coarse, split] = [levels[state.to], null as Level | null, 1];
      if (state.from !== state.to) {
        const done = (now - state.since) / splitTime;
        if (done >= 1) state.from = state.to;
        else {
          const [near, far] = [Math.min(state.from, state.to), Math.max(state.from, state.to)];
          [level, coarse, split] = [levels[near], levels[far], state.to < state.from ? easeOut(done) : 1 - easeOut(done)];
          again = true;
        }
      }

      // The rest fades as something is lit, and comes back when nothing is.
      const wanted = state.light ? 1 : 0;
      if (state.light) state.shownLight = state.light;
      if (state.dim !== wanted) {
        state.dim = still ? wanted : wanted ? Math.min(1, state.dim + passed / fadeTime) : Math.max(0, state.dim - passed / fadeTime);
        again ||= state.dim !== wanted;
      }
      if (!state.dim) state.shownLight = null;
      const light = state.shownLight;

      // Titles are fitted again when the level, the zoom or what is lit has changed.
      const named = `${state.to} ${state.light ? state.light.pairs.length : ""} ${state.hovered?.lead.id ?? ""} ${picked?.id ?? ""}`;
      if (named !== state.named || Math.abs(Math.log(view.zoom / (state.namedZoom || 1))) > 0.03) {
        [state.named, state.namedZoom] = [named, view.zoom];
        const lit = state.light?.lit;
        const pickedIn = picked ? levels[state.to].clusters[levels[state.to].of[picked.index]] : null;
        const isStrong = lit ? (item: PlacedItem) => Boolean(lit[item.index]) : bright ? (item: PlacedItem) => Boolean(bright[item.index]) : null;
        // The lines a title keeps off: those drawn at this zoom, or those of what is lit.
        const [here, strokes] = [levels[state.to], [] as Stroke[]];
        const kept = state.light ? litLines(state.light, here) : null;
        for (const { a, b, rank } of here.lines) {
          if (kept ? !kept.has(a * here.clusters.length + b) : strengthOf(rank, view.zoom, state.whole) < 0.3) continue;
          const [from, to] = [here.clusters[a], here.clusters[b]];
          strokes.push([from.x * view.zoom, from.y * view.zoom, to.x * view.zoom, to.y * view.zoom]);
        }
        const fitted = fitNames(
          here.clusters.map((cluster) => ({ cluster, size: sizeOf(cluster, view.zoom) })),
          strokes,
          view.zoom,
          (item) => {
            let words = state.words.get(item.id);
            if (!words) {
              pen.font = `500 ${nameSize}px ${paint.family}`;
              state.words.set(item.id, (words = breakTitle(item.title, (text) => pen.measureText(text).width)));
            }
            return words;
          },
          {
            most: lit ? Infinity : namesAt(state.to),
            // A cluster is named for its most linked item, of those still at full strength; a block of the field has none.
            named: (cluster) => {
              if (cluster === pickedIn && picked && (isStrong?.(picked) ?? true)) return picked;
              if (cluster.loose && cluster.items.length > 1 && cluster !== state.hovered) return null;
              if (!isStrong) return cluster.lead;
              return cluster.items.reduce<PlacedItem | null>((best, item) => (isStrong(item) && (!best || byWeight(item, best) < 0) ? item : best), null);
            },
            solid: (cluster) => !isStrong || cluster.items.some(isStrong),
            always: state.hovered ?? pickedIn,
          },
        );
        for (const name of state.names.values()) name.on = false;
        for (const name of fitted)
          state.names.set(name.key, {
            ...name,
            alpha: state.names.get(name.key)?.alpha ?? 0,
            on: true,
          });
      }
      for (const [key, name] of state.names) {
        name.alpha = still ? Number(name.on) : name.on ? Math.min(1, name.alpha + passed / fadeTime) : Math.max(0, name.alpha - passed / (fadeTime * 0.7));
        if (!name.on && name.alpha <= 0) state.names.delete(key);
        else again ||= name.alpha !== Number(name.on);
      }

      draw(pen, paint, {
        ...size.current,
        ratio: canvas.current!.width / size.current.width,
        camera: view,
        level,
        coarse,
        split,
        lit: light?.lit ?? null,
        whole: state.whole,
        covers: state.covers,
        litLines: (of) => litLines(light!, of),
        dim: state.dim,
        bright,
        picked,
        hovered: state.hovered,
        names: [...state.names.values()],
        caption,
      });
      if (again) state.request = requestAnimationFrame(paintFrame);
      else state.last = 0;
    }
    const state = scene.current;
    painter.current = paintFrame;
    return () => {
      cancelAnimationFrame(state.request);
      state.request = 0;
    };
  }, []);
  const redraw = useCallback(() => {
    scene.current.request ||= requestAnimationFrame((now) => painter.current(now));
  }, []);

  /** Lights what is pointed at, or else what is picked. Pointing at something with no links fades nothing. */
  const relight = useCallback(() => {
    const state = scene.current;
    const pointed = state.hovered && state.hovered.items.some((item) => item.near.length) ? state.hovered : null;
    const target = pointed ?? live.current.picked;
    state.light = target ? lightOf(target, items.length) : null;
    redraw();
  }, [items, redraw]);

  useEffect(() => {
    live.current = { levels, bright, caption, picked: pickedShown };
    // A cluster of the levels before is no longer on the graph.
    if (scene.current.levels !== levels) scene.current.hovered = null;
    scene.current.named = "";
    relight();
  }, [levels, bright, caption, pickedShown, relight]);

  // The colours are the theme's, read again when it changes; the titles are measured again when the type arrives.
  useEffect(() => {
    const read = () => {
      scene.current.paint = readPaint(frame.current!);
      scene.current.words.clear();
      scene.current.named = "";
      redraw();
    };
    read();
    void document.fonts.ready.then(read);
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    return () => observer.disconnect();
  }, [redraw]);

  const look = useCallback(
    (to: Viewport) => {
      camera.current = to;
      redraw();
    },
    [redraw],
  );
  // The graph moving under a still pointer is not the pointer resting on a node.
  const point = useCallback(
    (cluster: Cluster | null) => {
      if (scene.current.hovered === cluster) return;
      scene.current.hovered = cluster;
      // React Flow's pane is what the pointer is over: its cursor says a node can be pressed.
      frame.current?.querySelector<HTMLElement>(".react-flow__pane")?.style.setProperty("cursor", cluster ? "pointer" : "");
      relight();
    },
    [relight],
  );
  useOnViewportChange({ onStart: () => point(null), onChange: look });

  /** The camera that shows the whole graph between the panels. */
  const whole = useCallback((): Viewport => {
    const { width, height } = size.current;
    const room = width < phone ? { x: 28, top: 84, bottom: 88 } : { x: 44, top: 72, bottom: 48 };
    const fit = Math.min(1, (width - 2 * room.x) / extent.width, (height - room.top - room.bottom) / extent.height);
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
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      Object.assign(canvas.current!, {
        width: Math.round(width * ratio),
        height: Math.round(height * ratio),
      });
      setNarrow(width < phone);
      scene.current.whole = whole().zoom;
      // Again each time the page comes back: React Flow has gone back to its start.
      camera.current ??= whole();
      void setViewport(camera.current);
      look(camera.current);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [whole, setViewport, look]);

  // Where the panels float, so no title is drawn under one. They come and go with what is picked and shown.
  useEffect(() => {
    const box = frame.current!.getBoundingClientRect();
    scene.current.covers = [...panels.current!.querySelectorAll("[data-map-cover]")].map((panel) => {
      const { left, top, right, bottom } = panel.getBoundingClientRect();
      // The ground under the search runs the width of the graph.
      const band = panel.hasAttribute("data-map-ground");
      return [band ? 0 : left - box.left - 4, top - box.top - 4, band ? box.width : right - box.left + 4, bottom - box.top + 4];
    });
    redraw();
  });

  /** The cluster or node under a point of the window, if any. */
  const hit = useCallback((event: { clientX: number; clientY: number }): Cluster | null => {
    const [view, level, box] = [camera.current, scene.current.levels?.[scene.current.to], frame.current?.getBoundingClientRect()];
    if (!view || !level || !box) return null;
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    let [best, nearest] = [null as Cluster | null, Infinity];
    for (const cluster of level.clusters) {
      const away = Math.hypot(cluster.x * view.zoom + view.x - x, cluster.y * view.zoom + view.y - y);
      if (away > sizeOf(cluster, view.zoom) + 4 || away >= nearest) continue;
      [best, nearest] = [cluster, away];
    }
    return best;
  }, []);

  /** Picks an item. The graph moves, and draws back if it must, so the item and what it is linked to are clear of the card. */
  const pick = useCallback(
    (item: PlacedItem, to: Viewport = camera.current!, duration = step) => {
      const { width, height } = size.current;
      const docked = width < phone;
      // The room left by the panels, less what a title takes beside a node.
      const room = { left: 76, top: 96, right: (docked ? 16 : cardWidth + 28) + 76, bottom: (docked ? dockedRoom : 40) + 40 };
      const [wide, tall] = [width - room.left - room.right, height - room.top - room.bottom];
      const boxOf = (around: PlacedItem[]) => {
        const [left, top] = [Math.min(...around.map((one) => one.x - one.r)), Math.min(...around.map((one) => one.y - one.r))];
        return { left, top, wide: Math.max(...around.map((one) => one.x + one.r)) - left, tall: Math.max(...around.map((one) => one.y + one.r)) - top };
      };
      let box = boxOf([item, ...item.near]);
      // Never closer for a pick, and no further out than where every item still stands alone.
      const zoom = Math.max(Math.min(to.zoom, wide / box.wide, tall / box.tall), Math.min(to.zoom, alone));
      if (box.wide * zoom > wide || box.tall * zoom > tall) box = boxOf([item]);
      const within = (from: number, long: number, least: number, room: number) => (long > room ? least + (room - long) / 2 - from : from < least ? least - from : from + long > least + room ? least + room - long - from : 0);
      let [x, y] = [to.x, to.y];
      if (zoom !== to.zoom) [x, y] = [width / 2 - ((width / 2 - x) / to.zoom) * zoom, height / 2 - ((height / 2 - y) / to.zoom) * zoom];
      x += within(box.left * zoom + x, box.wide * zoom, room.left, wide);
      y += within(box.top * zoom + y, box.tall * zoom, room.top, tall);
      setPicked(item.id);
      if (to !== camera.current || x !== to.x || y !== to.y || zoom !== to.zoom) go({ zoom, x, y }, duration);
    },
    [go],
  );

  /** Search takes the graph to an item, close enough to read it and what is round it. */
  function fly(item: PlacedItem) {
    const { width, height } = size.current;
    const zoom = Math.max(camera.current!.zoom, reading);
    setFocused(null);
    setOff((was) => (was.has(layerOf(item)) ? new Set([...was].filter((layer) => layer !== layerOf(item))) : was));
    focusCard.current = true;
    pick(item, { zoom, x: width / 2 - item.x * zoom, y: height / 2 - item.y * zoom }, flight);
  }
  // The card is on the page, new or back from the focus view: the cursor goes to it.
  useEffect(() => {
    if (!focusCard.current || !pickedId || focusedId) return;
    focusCard.current = false;
    card.current?.focus({ preventScroll: true });
  }, [pickedId, focusedId]);

  /** A cluster opens as a map's marker does: the graph goes in on it, just far enough for it to split. */
  function open(cluster: Cluster) {
    const { width, height } = size.current;
    const all = scene.current.levels!;
    let at = scene.current.to;
    while (at > 0 && all[at].clusters[all[at].of[cluster.lead.index]].items.length >= cluster.items.length) at -= 1;
    const zoom = Math.min(closest, all[at].zoom * 1.04);
    const [xs, ys] = [cluster.items.map((item) => item.x), cluster.items.map((item) => item.y)];
    go({
      zoom,
      x: width / 2 - ((Math.min(...xs) + Math.max(...xs)) / 2) * zoom,
      y: height / 2 - ((Math.min(...ys) + Math.max(...ys)) / 2) * zoom,
    });
  }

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

  // Escape goes back one step: out of the focus view, then off the item picked, then off the tag, then off the filter.
  const backToGraph = useCallback(() => {
    focusCard.current = true;
    setFocused(null);
  }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isEditable(event.target)) return;
      // Not while the page is kept, hidden, behind another, nor under a dialog.
      if (!frame.current?.offsetParent || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      if (focusedId) return backToGraph();
      if (pickedId) setPicked(null);
      else if (tagId) setTag(null);
      else if (filter) setFilter(null);
      else return;
      frame.current.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [focusedId, pickedId, tagId, filter, backToGraph]);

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
    else if (event.key === "+" || event.key === "=") zoomBy(stride);
    else if (event.key === "-") zoomBy(1 / stride);
    else return;
    event.preventDefault();
  }

  const control = narrow ? "tap" : "sm";
  const reach = 1600;
  return (
    <div
      ref={frame}
      tabIndex={0}
      role="group"
      aria-label="Graph of your sources, primitives and atomic essays. Arrow keys move it, plus and minus zoom, and F finds an item."
      onKeyDown={press}
      data-map
      className="absolute inset-0 overflow-hidden bg-graph-board outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <div inert={focused !== null} className={cn("absolute inset-0 transition-opacity duration-200", focused && "opacity-0")}>
        <ReactFlow
          className="[--xy-attribution-background-color:transparent] [--xy-background-color:transparent]"
          minZoom={furthest}
          maxZoom={closest}
          translateExtent={[
            [extent.left - reach, extent.top - reach],
            [extent.right + reach, extent.bottom + reach],
          ]}
          onPaneClick={(event) => {
            const cluster = hit(event);
            if (!cluster) setPicked(null);
            else if (cluster.items.length === 1) pick(cluster.lead);
            else open(cluster);
          }}
          onPaneMouseMove={(event) => {
            if (!event.buttons) point(hit(event));
          }}
          onPaneMouseLeave={() => point(null)}
          zoomOnDoubleClick={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          panActivationKeyCode={null}
          zoomActivationKeyCode={null}
          attributionPosition="bottom-left"
        >
          <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
        </ReactFlow>
      </div>

      <div ref={panels} inert={focused !== null} className={cn("pointer-events-none absolute inset-0 transition-opacity duration-200", focused && "opacity-0")}>
        {/* The ground under the search and the layers, so the graph passes out of sight beneath them and not behind them. */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-20 bg-linear-to-b from-graph-board from-65% to-transparent max-sm:h-24" />
        <div data-map-cover data-map-ground className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2">
          <MapSearch items={items} tags={tags} onPick={fly} onTag={(one) => setTag(one.id)} />
          <LayersMenu items={items} off={off} onOff={setOff} filter={filter} onFilter={setFilter} size={control} />
          {tag && (
            <FilterPill name={`#${tag.name}`} count={items.filter((item) => item.tagIds.includes(tag.id)).length} clear={`Stop showing ${tag.name}`} onClear={() => setTag(null)} size={control} />
          )}
          {filter && (
            <FilterPill
              name={filterLabels[filter]}
              count={items.filter((item) => passes(filter, item)).length}
              clear={`Stop showing ${filterLabels[filter].toLowerCase()}`}
              onClear={() => setFilter(null)}
              size={control}
            />
          )}
        </div>
        <div data-map-cover className={cn("absolute end-3", narrow ? "bottom-6" : "bottom-3")}>
          <ZoomPill onZoom={zoomBy} onFit={() => go(whole())} size={control} />
        </div>
        {pickedShown && (
          <ItemCard
            ref={card}
            item={pickedShown}
            tags={tags.filter((one) => pickedShown.tagIds.includes(one.id)).sort((a, b) => a.name.localeCompare(b.name))}
            size={control}
            onTag={(one) => setTag(one.id)}
            onFocus={() => setFocused(pickedShown.id)}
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
          onBack={backToGraph}
          spotOf={(item) => {
            const { x, y, zoom } = camera.current!;
            return { x: item.x * zoom + x, y: item.y * zoom + y };
          }}
        />
      )}
    </div>
  );
}
