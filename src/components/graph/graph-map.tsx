"use client";

import "@xyflow/react/style.css";

import { ReactFlow, ReactFlowProvider, useOnViewportChange, useReactFlow, type Viewport } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { byWeight, type Filter, filterLabels, type GraphTag, type Layer, layerOf, passes, type PlacedItem } from "@/lib/graph/graph";
import { pitch } from "@/lib/graph/layout";
import { alone, buildLevels, type Cluster, type Level, levelAt, sizeOf, strengthOf, stride } from "@/lib/graph/levels";
import { breakTitle, fitNames, nameSize, type Stroke, type Words } from "@/lib/graph/names";
import { type Depth, depths, sharedFrom, stepsFrom } from "@/lib/graph/steps";
import { cn } from "@/lib/utils";

import { draw, type DrawnName, type Paint, readPaint } from "./draw";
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
/** A pick draws the graph back no further than this to show all its steps: further out, what it shows would be lost in clusters. */
const nearby = 0.74;
/** How many titles a level shows from far off: a few place names, not a list. Close in, as many as fit. */
const namesAt = (level: number) => (level ? Math.max(8, 44 - 9 * level) : Infinity);
/** The room the list of what is linked to nothing takes from its corner: a mark and the longest sort's name and count. */
const listRoom = 132;

const phone = 640;
const cardWidth = 288;
// The most of a phone's screen the card at its foot takes.
const dockedRoom = 330;

/** Where the depth chosen is kept between visits. */
const depthKey = "hone:graph:depth";
/** By count, the reach of one item on a screen that shows the whole graph at a fifth of its size or more; less on a smaller one. */
const massOf = (whole: number) => 4.6 * Math.min(1, Math.max(0.5, whole / 0.2));

function keptDepth(): Depth {
  try {
    const kept = Number(window.localStorage.getItem(depthKey));
    return depths.find((one) => one === kept) ?? 2;
  } catch {
    return 2;
  }
}

/** What is pointed at or picked, and what it lights up: itself, what is within so many steps of links of it, and the lines between. */
type Light = {
  /** By item number: 0 for unlit, else the step, the item itself counting as one step. */
  lit: Uint8Array;
  /** Two items' numbers and the step of the line between them. */
  pairs: [number, number, number][];
  lines: Map<Level, Map<number, number>>;
  /** By item number: two steps off and reached through this many of what the picked item is linked to. */
  shared: Uint8Array | null;
};

function lightOf(target: PlacedItem | Cluster, size: number, depth: number, isOn: (item: PlacedItem) => boolean): Light {
  const pairs: [number, number, number][] = [];
  if ("items" in target) {
    // A cluster pointed at shows one step: what it holds and what that is linked to.
    const lit = new Uint8Array(size);
    for (const item of target.items) {
      lit[item.index] = 1;
      for (const other of item.near) {
        lit[other.index] = 1;
        pairs.push([item.index, other.index, 1]);
      }
    }
    return { lit, pairs, lines: new Map(), shared: null };
  }
  const { steps, reached } = stepsFrom(target, size, depth, isOn);
  for (const item of reached) {
    if (steps[item.index] >= depth) continue;
    // Each link once, from its nearer end; one between two items of the same step is of the next.
    for (const other of item.near) {
      const [from, to] = [steps[item.index], steps[other.index]];
      if (to > from || (to === from && item.index < other.index)) pairs.push([item.index, other.index, from + 1]);
    }
  }
  const shared = new Uint8Array(size);
  for (const { item, through } of sharedFrom(target, steps)) shared[item.index] = Math.min(255, through);
  return { lit: Uint8Array.from(steps, (step) => (step < 0 ? 0 : Math.max(1, step))), pairs, lines: new Map(), shared };
}

/** The lines of a level that a light keeps, each with its step: keys of `a * clusters + b`. */
function litLines(light: Light, level: Level): Map<number, number> {
  let lines = light.lines.get(level);
  if (!lines) {
    lines = new Map();
    for (const [i, j, step] of light.pairs) {
      const [a, b] = [level.of[i], level.of[j]];
      if (a < 0 || b < 0 || a === b) continue;
      const key = Math.min(a, b) * level.clusters.length + Math.max(a, b);
      lines.set(key, Math.min(step, lines.get(key) ?? step));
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

  // The path walked from item to item: the last is the one picked.
  const [trail, setTrail] = useState<string[]>([]);
  const pickedId = trail[trail.length - 1] ?? null;
  // How many steps of links a picked item shows, remembered between visits.
  const [depth, setDepth] = useState<Depth>(keptDepth);
  const [byCount, setByCount] = useState(true);
  const [focusedId, setFocused] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [tagId, setTag] = useState<string | null>(null);
  const [off, setOff] = useState<ReadonlySet<Layer>>(new Set());
  const [narrow, setNarrow] = useState(false);
  // The zoom that shows the whole graph, once the screen has been measured: the far view is made for it.
  const [wholeZoom, setWholeZoom] = useState(1);
  // A layer switched off takes what was picked from it too.
  const picked = (pickedId && byId.get(pickedId)) || null;
  const pickedShown = picked && !off.has(layerOf(picked)) ? picked : null;
  const focused = (focusedId && byId.get(focusedId)) || null;
  const tag = tags.find((one) => one.id === tagId) ?? null;

  // The field of what is linked to nothing: where it is, which does not change with the layers.
  const field = useMemo(() => {
    const loose = items.filter((item) => !item.near.length);
    if (!loose.length) return null;
    const xs = loose.flatMap((item) => [item.x - pitch[item.shape] / 2, item.x + pitch[item.shape] / 2]);
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...loose.map((item) => item.y - pitch[item.shape] / 2)),
    };
  }, [items]);
  const mass = byCount ? massOf(wholeZoom) : 0;
  const isOn = useCallback((item: PlacedItem) => !off.has(layerOf(item)), [off]);
  // What the picked item shows: everything within the depth chosen, and of that what two or more of its links share.
  const shared = useMemo(() => (pickedShown && depth > 1 ? sharedFrom(pickedShown, stepsFrom(pickedShown, items.length, depth, isOn).steps) : []), [pickedShown, items, depth, isOn]);
  const walked = useMemo(() => trail.flatMap((id) => byId.get(id) ?? []), [trail, byId]);
  const levels = useMemo(
    () =>
      buildLevels(
        items.filter((item) => !off.has(layerOf(item))),
        items.length,
        furthest,
        wholeZoom,
        { x: field?.left ?? 0, y: field?.top ?? 0 },
        mass,
      ),
    [items, off, wholeZoom, field, mass],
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
  // It says what it is, once, over its corner; with none of it switched on there is nothing to name.
  const caption = useMemo(() => (field && levels[0].clusters.some((cluster) => cluster.loose) ? { x: field.left, y: field.top, text: filterLabels.unlinked } : null), [field, levels]);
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
  const live = useRef({ levels, bright, caption, picked: pickedShown, depth, isOn, walked, mass });

  const painter = useRef<FrameRequestCallback>(() => {});
  useEffect(() => {
    function paintFrame(now: number) {
      const state = scene.current;
      state.request = 0;
      const [pen, view, paint] = [canvas.current?.getContext("2d"), camera.current, state.paint];
      const { levels, bright, caption, picked, walked, mass } = live.current;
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
          here.clusters.map((cluster) => ({
            cluster,
            size: sizeOf(cluster, view.zoom, mass),
          })),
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
            most: lit || here.far ? Infinity : namesAt(state.to),
            // From far off the atomic essays are named first, by how many primitives each uses, then the sources.
            first: here.far ? (a, b) => Number(b.shape === "essay") - Number(a.shape === "essay") || b.primitives.length - a.primitives.length || byWeight(a, b) : undefined,
            // A cluster is named for its most linked item, of those still at full strength. A row of the list has its sort beside it, and a block of the far view or of the field no name at all.
            named: (cluster) => {
              if (cluster.row) return null;
              if (cluster === pickedIn && picked && (isStrong?.(picked) ?? true)) return picked;
              if (here.far && !cluster.landmark) return null;
              if (cluster.loose && cluster.items.length > 1 && cluster !== state.hovered) return null;
              if (!isStrong) return cluster.lead;
              return cluster.items.reduce<PlacedItem | null>((best, item) => (isStrong(item) && (!best || byWeight(item, best) < 0) ? item : best), null);
            },
            solid: (cluster) => !isStrong || cluster.items.some(isStrong),
            always: state.hovered ?? pickedIn,
          },
        );
        // What is pointed at, two steps off: under its title, how many of the picked item's links it is reached through.
        const through = state.hovered?.items.length === 1 ? state.light?.shared?.[state.hovered.lead.index] : 0;
        const pointed = through ? fitted.find((name) => name.key === state.hovered!.lead.id) : null;
        if (pointed) {
          const line = `through ${through} of its links`;
          pen.font = `500 ${nameSize}px ${paint.family}`;
          pointed.words = { lines: [...pointed.words.lines, line], width: Math.max(pointed.words.width, pen.measureText(line).width) };
        }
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
        mass,
        shared: light?.shared ?? null,
        trail: picked ? walked : [],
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
    // With an item picked its light stays: what is pointed at is named, and can be walked to.
    const { picked, depth, isOn } = live.current;
    const target = picked ?? pointed;
    state.light = target ? lightOf(target, items.length, depth, isOn) : null;
    redraw();
  }, [items, redraw]);

  useEffect(() => {
    live.current = { levels, bright, caption, picked: pickedShown, depth, isOn, walked, mass };
    // A cluster of the levels before is no longer on the graph.
    if (scene.current.levels !== levels) scene.current.hovered = null;
    scene.current.named = "";
    relight();
  }, [levels, bright, caption, pickedShown, depth, isOn, walked, mass, relight]);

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
    const fitIn = (wide: number) => Math.min(1, wide / extent.width, (height - room.top - room.bottom) / extent.height);
    // From far off the field is a list, which may be wider than the field itself is there.
    const list = field ? Math.max(0, listRoom - (field.right - field.left) * fitIn(width - 2 * room.x)) : 0;
    const fit = fitIn(width - 2 * room.x - list);
    return {
      zoom: fit,
      x: room.x + (width - 2 * room.x - list - extent.width * fit) / 2 - extent.left * fit,
      y: room.top + (height - room.top - room.bottom - extent.height * fit) / 2 - extent.top * fit,
    };
  }, [extent, field]);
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
      setWholeZoom(scene.current.whole);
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
    scene.current.covers = [...panels.current!.querySelectorAll("[data-map-cover], [data-map-covers] > *")].map((panel) => {
      const { left, top, right, bottom } = panel.getBoundingClientRect();
      return [left - box.left - 4, top - box.top - 4, right - box.left + 4, bottom - box.top + 4];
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
      if (away > sizeOf(cluster, view.zoom, live.current.mass) + 4 || away >= nearest) continue;
      [best, nearest] = [cluster, away];
    }
    return best;
  }, []);

  /** Moves the graph, and draws it back if it must, so an item and what it shows at a depth are clear of the card. */
  const show = useCallback(
    (item: PlacedItem, to: Viewport = camera.current!, duration = step, deep: number = depth) => {
      const { width, height } = size.current;
      const docked = width < phone;
      // The room left by the panels, less what a title takes beside a node.
      const room = {
        left: 76,
        top: 96,
        right: (docked ? 16 : cardWidth + 28) + 76,
        bottom: (docked ? dockedRoom : 40) + 40,
      };
      const [wide, tall] = [width - room.left - room.right, height - room.top - room.bottom];
      const boxOf = (around: PlacedItem[]) => {
        const [left, top] = [Math.min(...around.map((one) => one.x - one.r)), Math.min(...around.map((one) => one.y - one.r))];
        return {
          left,
          top,
          wide: Math.max(...around.map((one) => one.x + one.r)) - left,
          tall: Math.max(...around.map((one) => one.y + one.r)) - top,
        };
      };
      // Never closer for a pick. All that is shown where that fits without drawing far back; else the first step, no further out than where every item stands alone; else the item.
      let [box, zoom] = [boxOf([item]), to.zoom];
      for (const [around, furthest] of [
        [stepsFrom(item, items.length, deep, isOn).reached, nearby],
        [[item, ...item.near.filter(isOn)], alone],
      ] satisfies [PlacedItem[], number][]) {
        const [all, fit] = [boxOf(around), Math.min(to.zoom, furthest)];
        const least = Math.max(Math.min(to.zoom, wide / all.wide, tall / all.tall), fit);
        if (all.wide * least > wide || all.tall * least > tall) continue;
        [box, zoom] = [all, least];
        break;
      }
      const within = (from: number, long: number, least: number, room: number) =>
        long > room ? least + (room - long) / 2 - from : from < least ? least - from : from + long > least + room ? least + room - long - from : 0;
      let [x, y] = [to.x, to.y];
      if (zoom !== to.zoom) [x, y] = [width / 2 - ((width / 2 - x) / to.zoom) * zoom, height / 2 - ((height / 2 - y) / to.zoom) * zoom];
      x += within(box.left * zoom + x, box.wide * zoom, room.left, wide);
      y += within(box.top * zoom + y, box.tall * zoom, room.top, tall);
      if (to !== camera.current || x !== to.x || y !== to.y || zoom !== to.zoom) go({ zoom, x, y }, duration);
    },
    [go, items, depth, isOn],
  );
  /**
   * Picks an item. One linked to the item picked before it is a step on from
   * it, and the path walked is kept; one already on the path goes back to it;
   * any other starts a new path.
   */
  const pick = useCallback(
    (item: PlacedItem, to?: Viewport, duration?: number) => {
      setTrail((was) => {
        const at = was.indexOf(item.id);
        if (at >= 0) return was.slice(0, at + 1);
        return byId.get(was[was.length - 1] ?? "")?.near.includes(item) ? [...was, item.id] : [item.id];
      });
      show(item, to, duration);
    },
    [byId, show],
  );
  function choose(deep: Depth) {
    setDepth(deep);
    try {
      window.localStorage.setItem(depthKey, String(deep));
    } catch {
      // A browser that keeps nothing: the choice lasts for this visit.
    }
    if (pickedShown) show(pickedShown, undefined, undefined, deep);
  }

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
      if (pickedId) {
        // Back one step of the path walked, and off the item when there is none.
        const back = byId.get(trail[trail.length - 2] ?? "");
        setTrail(trail.slice(0, -1));
        if (back) show(back);
      } else if (tagId) setTag(null);
      else if (filter) setFilter(null);
      else return;
      frame.current.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [focusedId, pickedId, tagId, filter, backToGraph, trail, byId, show]);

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
            if (!cluster) setTrail([]);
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
        <div data-map-covers className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2">
          <MapSearch items={items} tags={tags} onPick={fly} onTag={(one) => setTag(one.id)} />
          <LayersMenu items={items} off={off} onOff={setOff} filter={filter} onFilter={setFilter} byCount={byCount} onByCount={setByCount} size={control} />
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
            onClose={() => setTrail([])}
            depth={depth}
            onDepth={choose}
            shared={shared}
            trail={walked}
            onPick={(item) => pick(item)}
            onEndTrail={() => setTrail([pickedShown.id])}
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
