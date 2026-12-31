"use client";

import { ArrowUpRightIcon, FocusIcon, PanelRightIcon, UnlinkIcon, WaypointsIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { isEditable } from "@/components/inbox/editable";
import { linkActions, type MenuGroups, WithMenu } from "@/components/shell/menu";
import { showPanel, SidePanel, usePanel } from "@/components/shell/side-panel";
import { saveMapPlaces } from "@/lib/graph/actions";
import { type Filter, filterLabels, filters, type GraphTag, type Layer, layerOf, passes, type Place, type PlacedItem } from "@/lib/graph/graph";
import { carryOn, grab, isWarm, makeSim, release, rest, settle, type Sim, stir, tick } from "@/lib/graph/sim";
import { type Depth, depths, sharedFrom, stepsFrom } from "@/lib/graph/steps";
import { type Box, breakTitle, fitTitles, type Spot, titleFrom, titleSize, type Wanted, type Words } from "@/lib/graph/titles";
import { isPhone } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

import { type Camera, draw, type DrawnTitle, type Handle, handleAt, handleAway, handleSize, type Links, lineLook, type Paint, reachOf, readPaint, stepsIn, titleScaleOf } from "./draw";
import { FocusView } from "./focus-view";
import { type Display, FilterPill, ItemCard, LayersMenu, LinkPill, overGraph, stride, usual, ZoomPill } from "./map-panels";
import { MapSearch } from "./map-search";

// The curve and times of the motion skills: a flight across the graph eases in
// and out, since it moves what is already there; a step of the zoom and a fade
// are short and ease out. A node under the finger has no curve at all: it is
// where the finger is, and the springs do the rest when it is let go.
const flight = 520;
const step = 220;
const fadeTime = 150;
/** What is pointed at is lit, and the rest dimmed, in this long: quicker than a title comes, since it answers the hand. */
const lightTime = 80;
/** The wheel's zoom closes on where it was sent by this share each 70ms: soft, and never behind the hand. */
const glide = 70;
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 4;
export const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** As far in as the graph goes: linked nodes, 30 apart on the graph, are 360px apart on the screen. */
const closest = 12;
/** The furthest out, as a share of the zoom that shows the whole graph. */
const furthest = 0.6;
/** The whole graph is never shown larger than this: a few items are not blown up to fill a screen. */
const largest = 1.6;
/** Search flies in at least this many doublings from the whole graph: the titles round an item readable. */
const reading = 2.3;
/** A finger kept still on a node this long has taken hold of it: a swipe that starts on a node pans, as anywhere else. */
const holdTime = 300;
/** A pointer that has moved this far has dragged, not pressed. */
const slop = { mouse: 3, touch: 8 };

const phone = 640;
/** Too narrow for a panel beside the graph: what is picked comes up as a sheet at the foot. */
const docks = (width: number) => width < phone || isPhone();
/** The shell's details panel, which holds what is picked on anything wider than a phone. */
const panelName = "graph";
/** How much of the graph's right side the details panel stands over, whether or not it is open yet. */
const panelWidth = () => document.querySelector<HTMLElement>("[data-side-panel]")?.offsetWidth ?? 0;
// The most of a phone's screen the sheet at its foot may take: what room it is given before it has been measured.
const sheetShare = 0.5;

/** The handle takes a press this near its middle. */
const handleHit = 12;
/** A line takes a right click this near it. */
const lineHit = 6;

/** Where the depth, the display and what is kept at full strength are kept between visits. */
const filterKey = "hone:graph:filter";
const depthKey = "hone:graph:depth";
const displayKey = "hone:graph:display";

function keptDepth(): Depth {
  try {
    const kept = Number(window.localStorage.getItem(depthKey));
    return depths.find((one) => one === kept) ?? 2;
  } catch {
    return 2;
  }
}

function keptDisplay(): Display {
  try {
    const kept = JSON.parse(window.localStorage.getItem(displayKey) ?? "{}") as Partial<Display>;
    const within = (value: unknown, otherwise: number) => (typeof value === "number" && value >= 0.3 && value <= 3 ? value : otherwise);
    return { size: within(kept.size, usual.size), line: within(kept.line, usual.line), pull: within(kept.pull, usual.pull) };
  } catch {
    return usual;
  }
}

const nothing = () => () => {};
function keptFilter(): Filter | null {
  try {
    return filters.find((one) => one === window.localStorage.getItem(filterKey)) ?? null;
  } catch {
    return null;
  }
}

function keep(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // A browser that keeps nothing: the choice lasts for this visit.
  }
}

/** What is pointed at or picked, and what it lights up: itself, what is within so many steps of links of it, and the lines between. */
type Light = {
  /** By item number: 0 for unlit, else the step, the item itself counting as one step. */
  lit: Uint8Array;
  /** By link number: 0 for unlit, else the step of the line. */
  links: Uint8Array;
  /** By item number: two steps off and reached through this many of what the picked item is linked to. */
  shared: Uint8Array | null;
};

function lightOf(target: PlacedItem, size: number, links: Links, depth: number, isOn: (item: PlacedItem) => boolean): Light {
  const { steps } = stepsFrom(target, size, depth, isOn);
  // Each line is of the step after its nearer end; one between two items of the last step is not shown.
  const lines = Uint8Array.from(links.from, (a, at) => {
    const [from, to] = [steps[a], steps[links.to[at]]];
    return from < 0 || to < 0 || Math.min(from, to) >= depth ? 0 : Math.min(from, to) + 1;
  });
  const shared = new Uint8Array(size);
  for (const { item, through } of sharedFrom(target, steps)) shared[item.index] = Math.min(255, through);
  return { lit: Uint8Array.from(steps, (one) => (one < 0 ? 0 : Math.max(1, one))), links: lines, shared: depth > 1 ? shared : null };
}

type Extent = { left: number; top: number; right: number; bottom: number };

/** The box round everything, or with `linked` round only what has a link. */
function extentOf(sim: Sim, linked = false): Extent {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let at = 0; at < sim.size; at += 1) {
    if (linked && !sim.near[at].length) continue;
    left = Math.min(left, sim.x[at] - sim.r[at]);
    right = Math.max(right, sim.x[at] + sim.r[at]);
    top = Math.min(top, sim.y[at] - sim.r[at]);
    bottom = Math.max(bottom, sim.y[at] + sim.r[at]);
  }
  return { left, top, right, bottom };
}

/** Why the writer cannot link these two here, or null when they can. */
function refusal(from: PlacedItem, to: PlacedItem): string | null {
  if (from.near.includes(to)) return "Already linked";
  // It is not a note: what it uses is picked on its own page.
  return to.piece ? "Link this from the essay’s own page" : null;
}

// Up and to the right first, clear of the title under a node.
const turns = [-1, -3, 0, 4, 1, 3, -2, 2].map((eighth) => (eighth * Math.PI) / 4);

/** The side of a node its handle stands on: the one it was on, or the first with room, or the one with the most. */
function handleTurn(spot: Spot, spots: Spot[], was: number | null, width: number, height: number): number {
  let [best, most] = [turns[0], -Infinity];
  for (const turn of was === null ? turns : [was, ...turns]) {
    const [x, y] = [spot.x + (spot.reach + handleAway) * Math.cos(turn), spot.y + (spot.reach + handleAway) * Math.sin(turn)];
    if (x < handleHit || x > width - handleHit || y < handleHit || y > height - handleHit) continue;
    let room = Infinity;
    for (const other of spots) if (other.item !== spot.item) room = Math.min(room, Math.hypot(other.x - x, other.y - y) - other.reach);
    if (room >= handleHit) return turn;
    if (room > most) [best, most] = [turn, room];
  }
  return best;
}

type Ends = readonly [PlacedItem, PlacedItem];

type Gesture =
  | { kind: "pan"; id: number; x: number; y: number; from: Camera; moved: boolean; over: PlacedItem | null }
  | { kind: "node"; id: number; x: number; y: number; item: PlacedItem; dx: number; dy: number; moved: boolean }
  | { kind: "link"; id: number; x: number; y: number; from: PlacedItem; to: PlacedItem | null; moved: boolean }
  | { kind: "pinch"; apart: number; zoom: number };

/** The graph with everything over it: one canvas, a camera of its own, and a simulation that runs while anything is moving. */
export function GraphMap({
  items,
  tags,
  read,
  tied,
  fresh,
  onLink,
  onUnlink,
}: {
  items: PlacedItem[];
  tags: GraphTag[];
  /** What the server sent the items' places in. While it is the same, new items are the old ones with a link more or fewer. */
  read: Place[];
  /** Whether a line is there for another reason than a link between two notes. */
  tied: (a: PlacedItem, b: PlacedItem) => boolean;
  /** What the writer has just linked, by id: it is not faded, so the new line can be seen. */
  fresh: ReadonlySet<string>;
  onLink: (a: PlacedItem, b: PlacedItem) => void;
  onUnlink: (a: PlacedItem, b: PlacedItem) => void;
}) {
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  // The path walked from item to item: the last is the one picked.
  const [walk, setTrail] = useState<string[]>([]);
  // Where a link in it has been removed, it starts again from there.
  const trail = useMemo(() => {
    const broken = walk.findLastIndex((id, at) => at > 0 && !byId.get(id)?.near.some((one) => one.id === walk[at - 1]));
    return broken > 0 ? walk.slice(broken) : walk;
  }, [walk, byId]);
  const pickedId = trail[trail.length - 1] ?? null;
  // How many steps of links a picked item shows, and how the graph is drawn: both remembered between visits.
  const [depth, setDepth] = useState<Depth>(keptDepth);
  const [display, setDisplay] = useState<Display>(keptDisplay);
  const [focusedId, setFocused] = useState<string | null>(null);
  // As it was left, until the writer chooses.
  const [chosen, setChosen] = useState<Filter | null>();
  const left = useSyncExternalStore(nothing, keptFilter, () => null);
  const filter = chosen === undefined ? left : chosen;
  const [tagId, setTag] = useState<string | null>(null);
  const [off, setOff] = useState<ReadonlySet<Layer>>(new Set());
  const [narrow, setNarrow] = useState(false);
  // A layer switched off takes what was picked from it too.
  const picked = (pickedId && byId.get(pickedId)) || null;
  const pickedShown = picked && !off.has(layerOf(picked)) ? picked : null;
  // The link being made by hand: what it is from, and what the writer is over or has just tried.
  const [linkingId, setLinking] = useState<string | null>(null);
  const [aimedId, setAimed] = useState<string | null>(null);
  const linking = (linkingId && byId.get(linkingId)) || null;
  const aimed = (linking && aimedId && byId.get(aimedId)) || null;
  const focused = (focusedId && byId.get(focusedId)) || null;
  const tag = tags.find((one) => one.id === tagId) ?? null;

  const isOn = useCallback((item: PlacedItem) => !off.has(layerOf(item)), [off]);
  const hidden = useMemo(() => Uint8Array.from(items, (item) => Number(off.has(layerOf(item)))), [items, off]);
  // Every link once, with how well linked its two ends are: what the zoom draws first.
  const links = useMemo((): Links => {
    const pairs = items.flatMap((item) => item.near.filter((other) => item.index < other.index).map((other) => [item, other] as const));
    return {
      from: Uint32Array.from(pairs, ([a]) => a.index),
      to: Uint32Array.from(pairs, ([, b]) => b.index),
      weight: Float32Array.from(pairs, ([a, b]) => Math.min(1, Math.log(Math.sqrt(a.near.length * b.near.length)) / Math.log(7))),
    };
  }, [items]);
  // What the picked item shows: everything within the depth chosen, and of that what two or more of its links share.
  const shared = useMemo(() => (pickedShown && depth > 1 ? sharedFrom(pickedShown, stepsFrom(pickedShown, items.length, depth, isOn).steps) : []), [pickedShown, items, depth, isOn]);
  const walked = useMemo(() => trail.flatMap((id) => byId.get(id) ?? []), [trail, byId]);
  // What a tag or a filter keeps at full strength, by item number.
  const bright = useMemo(() => {
    if (!filter && !tagId) return null;
    const kept = Uint8Array.from(items, (item) => Number((!filter || passes(filter, item)) && (!tagId || item.tagIds.includes(tagId))));
    // With nothing to keep, as once everything is linked, nothing fades.
    if (!kept.includes(1)) return null;
    // What was just linked is no longer "not linked", and stays clear with its new line.
    return kept.map((one, at) => one || Number(fresh.has(items[at].id)));
  }, [items, filter, tagId, fresh]);

  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // What last pressed the graph: a menu event does not say in every browser.
  const pressedBy = useRef("");
  // The node, or the two ends of the line, a right click opened the menu on.
  const [asked, setAsked] = useState<{ item: PlacedItem } | { line: Ends } | null>(null);
  const card = useRef<HTMLElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const percent = useRef<HTMLSpanElement>(null);
  const camera = useRef<Camera | null>(null);
  const size = useRef({ width: 0, height: 0 });
  const focusCard = useRef(false);
  // What the drawing keeps between frames. None of it is the page's state: it changes many times a second.
  const scene = useRef({
    paint: null as Paint | null,
    request: 0,
    last: 0,
    sim: null as Sim | null,
    read: null as Place[] | null,
    extent: { left: -1, top: -1, right: 1, bottom: 1 } as Extent,
    /** The box round what has a link, and the zoom that shows everything. */
    core: { left: -1, top: -1, right: 1, bottom: 1 } as Extent,
    all: 1,
    whole: 1,
    /** The camera has not been moved by hand: it stays on the whole graph as the screen changes. */
    untouched: true,
    flight: null as { from: Camera; to: Camera; since: number; duration: number } | null,
    /** Where the wheel has sent the zoom, and the point of the screen that stays put. */
    zoomTo: null as { zoom: number; x: number; y: number } | null,
    hovered: null as PlacedItem | null,
    gesture: null as Gesture | null,
    /** The node a finger has been kept still on, before it is dragged. */
    held: null as PlacedItem | null,
    /** The last pointer was a mouse, which has a handle to draw a link from. */
    mouse: false,
    handle: null as Handle | null,
    /** Where on the screen the link being drawn has got to, and the node there if it will take it. */
    aim: null as { x: number; y: number; to: PlacedItem | null } | null,
    marked: null as Ends | null,
    hush: 1,
    pointers: new Map<number, { x: number; y: number }>(),
    light: null as Light | null,
    shownLight: null as Light | null,
    dim: 0,
    words: new Map<string, Words>(),
    titles: new Map<string, DrawnTitle>(),
    refit: true,
    /** Frames drawn while the simulation ran: titles are fitted on every third, since they ride with their nodes between. */
    frames: 0,
    fitted: { x: NaN, y: NaN, zoom: NaN },
    covers: [] as Box[],
    /** Something has moved since the places were last kept. */
    moved: false,
    saving: 0,
    holding: 0,
  });
  const live = useRef({ items, links, hidden, bright, filter, linking, picked: pickedShown, depth, isOn, walked, display });

  const painter = useRef<FrameRequestCallback>(() => {});
  const redraw = useCallback(() => {
    scene.current.request ||= requestAnimationFrame((now) => painter.current(now));
  }, []);

  /** The camera that shows the whole graph between the panels, clear of so much of the right side, or with `all` what has no link too on a phone. */
  const whole = useCallback((clear = 0, all = false): Camera => {
    const { height } = size.current;
    const width = size.current.width - clear;
    const { left, top, right, bottom } = scene.current.extent;
    const room = size.current.width < phone ? { x: 20, top: 76, bottom: 84 } : { x: 36, top: 64, bottom: 40 };
    const fit = (box: Extent) => Math.min((width - 2 * room.x) / (box.right - box.left), (height - room.top - room.bottom) / (box.bottom - box.top));
    // On a phone's tall screen all of it would be a small disc in the middle: there the linked part fills the width, and the unlinked ring round it runs off the sides, a pinch away.
    const core = scene.current.core;
    const zoom = Math.min(largest, !all && size.current.width < phone && core.right > core.left ? Math.max(fit(scene.current.extent), fit(core)) : fit(scene.current.extent));
    scene.current.all = Math.min(largest, fit(scene.current.extent));
    return {
      zoom,
      x: room.x + (width - 2 * room.x - (right - left) * zoom) / 2 - left * zoom,
      y: room.top + (height - room.top - room.bottom - (bottom - top) * zoom) / 2 - top * zoom,
    };
  }, []);
  /** As far out as the graph goes: a little past the zoom it opens at, and always far enough to see all of it. */
  const least = () => Math.min(scene.current.whole * furthest, scene.current.all * 0.9);

  /** Keeps where everything is, a moment after it has come to rest. */
  const save = useCallback(() => {
    const state = scene.current;
    window.clearTimeout(state.saving);
    state.saving = 0;
    if (!state.moved) return;
    state.moved = false;
    const round = (value: number) => Math.round(value * 100) / 100;
    void saveMapPlaces(live.current.items.map(({ id, x, y, piece }) => ({ id, x: round(x), y: round(y), piece })))
      .catch(() => ({ error: "" }))
      .then((result) => {
        // Not kept: it is tried again the next time the graph comes to rest.
        if ("error" in result) state.moved = true;
      });
  }, []);

  useEffect(() => {
    function paintFrame(now: number) {
      const state = scene.current;
      state.request = 0;
      const [pen, paint, sim] = [canvas.current?.getContext("2d"), state.paint, state.sim];
      const { items, links, hidden, bright, filter, linking, picked, walked, display } = live.current;
      const { width, height } = size.current;
      // Nothing runs while the tab or the page is hidden: it picks up when it is seen again.
      if (!pen || !camera.current || !paint || !sim || !width || document.hidden || !frame.current?.offsetParent) {
        state.last = 0;
        return;
      }
      const still = isStill();
      const passed = Math.min(64, now - (state.last || now - 16));
      state.last = now;
      let again = false;
      let ticked = false;
      let view = camera.current;

      // The simulation: a step a frame, two if the last frame was long, until it has cooled.
      if (isWarm(sim)) {
        for (let steps = passed > 25 ? 2 : 1; steps > 0; steps -= 1) tick(sim);
        for (const item of items) [item.x, item.y] = [sim.x[item.index], sim.y[item.index]];
        state.moved = ticked = true;
        if (isWarm(sim)) again = true;
        else {
          rest(sim);
          [state.extent, state.core] = [extentOf(sim), extentOf(sim, true)];
          state.whole = whole().zoom;
          state.saving ||= window.setTimeout(save, 700);
        }
      }

      // The camera: a flight to somewhere, or the wheel's zoom closing on where it was sent.
      if (state.flight) {
        const { from, to, since, duration } = state.flight;
        const done = still ? 1 : Math.min(1, (now - since) / duration);
        if (done >= 1) [view, state.flight] = [to, null];
        else {
          const eased = duration === flight ? easeInOut(done) : easeOut(done);
          const zoom = from.zoom * (to.zoom / from.zoom) ** eased;
          const middle = (at: Camera, long: number, key: "x" | "y") => (long / 2 - at[key]) / at.zoom;
          const [x, y] = [middle(from, width, "x") + (middle(to, width, "x") - middle(from, width, "x")) * eased, middle(from, height, "y") + (middle(to, height, "y") - middle(from, height, "y")) * eased];
          view = { zoom, x: width / 2 - x * zoom, y: height / 2 - y * zoom };
          again = true;
        }
      } else if (state.zoomTo) {
        const { zoom: to, x, y } = state.zoomTo;
        const near = Math.abs(Math.log(to / view.zoom)) < 0.004;
        const zoom = still || near ? to : view.zoom * (to / view.zoom) ** (1 - Math.exp(-passed / glide));
        view = { zoom, x: x - ((x - view.x) / view.zoom) * zoom, y: y - ((y - view.y) / view.zoom) * zoom };
        if (still || near) state.zoomTo = null;
        else again = true;
      }
      camera.current = view;
      if (percent.current) percent.current.textContent = `${Math.round(view.zoom * 100)}%`;

      // The rest fades as something is lit, and comes back when nothing is.
      const wanted = state.light ? 1 : 0;
      if (state.light) state.shownLight = state.light;
      if (state.dim !== wanted) {
        state.dim = still ? wanted : wanted ? Math.min(1, state.dim + passed / lightTime) : Math.max(0, state.dim - passed / lightTime);
        again ||= state.dim !== wanted;
      }
      if (!state.dim) state.shownLight = null;
      const light = state.shownLight;
      // While a link is drawn anything may be its other end, so what a tag or a filter fades comes back.
      const hush = linking ? 0 : 1;
      if (state.hush !== hush) {
        state.hush = still ? hush : hush ? Math.min(1, state.hush + passed / lightTime) : Math.max(0, state.hush - passed / lightTime);
        again ||= state.hush !== hush;
      }
      const grip = sim.grip >= 0 ? items[sim.grip] : state.held;

      // Titles are fitted again whenever anything they depend on has moved.
      if (state.refit || (ticked && (state.frames += 1) % 3 === 0) || view.x !== state.fitted.x || view.y !== state.fitted.y || view.zoom !== state.fitted.zoom) {
        [state.refit, state.fitted] = [false, view];
        const inward = stepsIn(view.zoom, state.whole);
        const lit = state.light?.lit;
        const [spots, asked] = [[] as Spot[], [] as (Wanted & { order: number })[]];
        // As the graph opens its few most linked are named: more of them on a wider screen, never one alone.
        const kept = linking ? null : bright;
        // The notes to be linked have few links or none, so by weight they would be named last: here each is named as soon as there is room.
        const soon = filter === "unlinked" && kept !== null;
        const first = Math.max(3, Math.round(width / 220));
        for (const item of items) {
          if (hidden[item.index]) continue;
          const [x, y] = [item.x * view.zoom + view.x, item.y * view.zoom + view.y];
          if (x < -110 || x > width + 110 || y < -60 || y > height + 20) continue;
          const spot = { item, x, y, reach: reachOf(item, view.zoom, display.size) };
          // No title lies over a node, a faded one included.
          spots.push(spot);
          // What is pointed at, held or picked is always named. Under a light, all it lights is offered, the nearest step first; otherwise titles come by weight as the zoom grows, and further out than the graph opens there are none.
          const forced = item === state.hovered || item === picked || item === grip || item === linking;
          const far = lit ? lit[item.index] : kept ? kept[item.index] : 1;
          let order = item.rank - (state.titles.get(item.id)?.on ? items.length / 4 : 0);
          if (forced) order = -Infinity;
          else if (!far || (!lit && (inward < -0.02 || (!soon && inward < titleFrom(item.rank, items.length, first))))) continue;
          else if (lit) order += (far - 3) * items.length;
          let words = state.words.get(item.id);
          if (!words) {
            pen.font = `600 ${titleSize}px ${paint.family}`;
            state.words.set(item.id, (words = breakTitle(item.title, (text) => pen.measureText(text).width)));
          }
          const shown = state.titles.get(item.id);
          asked.push({ ...spot, words, order, forced, keen: Boolean(lit) || item.rank < first, leads: !lit && item.rank < first, was: shown?.on ? shown.side : undefined });
        }
        const holder = state.mouse && !linking && !grip ? (state.hovered ?? picked) : null;
        const spot = holder && !holder.piece ? spots.find((one) => one.item === holder) : undefined;
        state.handle = spot ? { item: spot.item, turn: handleTurn(spot, spots, state.handle?.item === spot.item ? state.handle.turn : null, width, height) } : null;
        // No title lies over the handle, its own node's included.
        const grounds = state.handle ? [...spots, { item: state.handle.item, ...handleAt(state.handle, view, display.size), reach: handleSize }] : spots;
        asked.sort((a, b) => (a.order === b.order ? 0 : a.order - b.order));
        for (const title of state.titles.values()) title.on = false;
        for (const { item, words, side, raised, dx, dy } of fitTitles(asked, grounds, state.covers, width, height, titleScaleOf(view.zoom))) {
          const strong = item === state.hovered || item === picked || item === grip || item === linking || Boolean(lit?.[item.index]);
          state.titles.set(item.id, { item, words, alpha: state.titles.get(item.id)?.alpha ?? 0, on: true, strong, side, raised, dx, dy });
        }
      }
      for (const [key, title] of state.titles) {
        // The title of what is pointed at or lit comes as quickly as its light does.
        const over = title.strong ? lightTime : fadeTime;
        title.alpha = still ? Number(title.on) : title.on ? Math.min(1, title.alpha + passed / over) : Math.max(0, title.alpha - passed / (over * 0.7));
        if (!title.on && title.alpha <= 0) state.titles.delete(key);
        else again ||= title.alpha !== Number(title.on);
      }

      draw(pen, paint, {
        width,
        height,
        ratio: canvas.current!.width / width,
        camera: view,
        whole: state.whole,
        items,
        links,
        off: hidden,
        bright,
        lit: light?.lit ?? null,
        litLinks: light?.links ?? null,
        shared: picked ? (light?.shared ?? null) : null,
        trail: picked ? walked : [],
        dim: state.dim,
        picked,
        hovered: grip ?? (linking ? null : state.hovered),
        held: grip,
        hush: state.hush,
        handle: state.handle,
        drawing: linking && { from: linking, to: state.aim?.to ?? null, at: state.aim },
        marked: state.marked,
        titles: [...state.titles.values()],
        nodeSize: display.size,
        lineWidth: display.line,
      });
      if (again) state.request = requestAnimationFrame(paintFrame);
      else state.last = 0;
    }
    const state = scene.current;
    painter.current = paintFrame;
    // Back from another tab: carry on from where it stopped.
    const seen = () => {
      if (!document.hidden) redraw();
    };
    document.addEventListener("visibilitychange", seen);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      cancelAnimationFrame(state.request);
      state.request = 0;
    };
  }, [redraw, save, whole]);

  // The simulation is made once for the items. Where they were left, they are; a graph seen for the first time settles from a fixed start.
  useEffect(() => {
    const state = scene.current;
    const pull = live.current.display.pull;
    const was = state.read === read ? state.sim : null;
    state.read = read;
    const leave = () => {
      // Leaving with something moved and not yet kept: it is kept now.
      if (state.moved) save();
    };
    if (was) {
      // A link more or fewer moves nothing, and neither does coming back to the page.
      state.sim = carryOn(makeSim(items, pull), was);
      for (const item of items) [item.x, item.y] = [was.x[item.index], was.y[item.index]];
      state.hovered = state.hovered && items[state.hovered.index];
      [state.light, state.shownLight, state.aim, state.marked, state.refit] = [null, null, null, null, true];
      redraw();
      return leave;
    }
    let sim: Sim = makeSim(items, pull);
    if (isWarm(sim)) {
      // Where it will come to rest is learnt first, so the camera is on the whole of it from the start, and a reader who has asked for no motion sees it already there.
      const rested = makeSim(items, pull);
      settle(rested);
      [state.extent, state.core] = [extentOf(rested), extentOf(rested, true)];
      if (isStill()) sim = rested;
      state.moved = true;
      if (!isWarm(sim)) state.saving ||= window.setTimeout(save, 700);
    } else [state.extent, state.core] = [extentOf(sim), extentOf(sim, true)];
    for (const item of items) [item.x, item.y] = [sim.x[item.index], sim.y[item.index]];
    [state.sim, state.hovered, state.light, state.refit] = [sim, null, null, true];
    state.titles.clear();
    state.words.clear();
    if (size.current.width) {
      state.whole = whole().zoom;
      if (state.untouched) camera.current = whole(0, live.current.filter === "unlinked");
    }
    redraw();
    return leave;
  }, [items, read, redraw, save, whole]);

  /** Lights what is picked to the depth chosen, or else what is pointed at and what it is linked to, as Obsidian does. Pointing at something with no links fades nothing. */
  const relight = useCallback(() => {
    const state = scene.current;
    const { items, links, linking, picked, depth, isOn } = live.current;
    const pointed = state.sim && state.sim.grip >= 0 ? items[state.sim.grip] : (state.held ?? state.hovered);
    const target = picked ?? (pointed?.near.length ? pointed : null);
    state.light = target && !linking ? lightOf(target, items.length, links, picked ? depth : 1, isOn) : null;
    state.refit = true;
    redraw();
  }, [redraw]);

  useEffect(() => {
    live.current = { items, links, hidden, bright, filter, linking, picked: pickedShown, depth, isOn, walked, display };
    relight();
  }, [items, links, hidden, bright, filter, linking, pickedShown, depth, isOn, walked, display, relight]);

  // A phone opens on what is linked; with "Not linked yet" kept from the last visit, on all of it.
  useEffect(() => {
    if (chosen !== undefined || left !== "unlinked" || !scene.current.untouched || !size.current.width) return;
    camera.current = whole(0, true);
    redraw();
  }, [chosen, left, whole, redraw]);

  // How strongly linked items pull together is the one setting that moves the graph: it settles again.
  const pull = useRef(display.pull);
  useEffect(() => {
    const sim = scene.current.sim;
    if (!sim || pull.current === display.pull) return;
    pull.current = sim.pull = display.pull;
    stir(sim, 0.5);
    if (isStill()) settle(sim);
    for (const item of live.current.items) [item.x, item.y] = [sim.x[item.index], sim.y[item.index]];
    scene.current.moved = true;
    if (!isWarm(sim)) scene.current.saving ||= window.setTimeout(save, 700);
    redraw();
  }, [display.pull, redraw, save]);

  // The colours are the theme's, read again when it changes; the titles are measured again when the type arrives.
  useEffect(() => {
    const read = () => {
      scene.current.paint = readPaint(frame.current!);
      scene.current.words.clear();
      scene.current.titles.clear();
      scene.current.refit = true;
      redraw();
    };
    read();
    void document.fonts.ready.then(read);
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    return () => observer.disconnect();
  }, [redraw]);

  const go = useCallback(
    (to: Camera, duration = flight) => {
      const state = scene.current;
      [state.zoomTo, state.untouched] = [null, false];
      state.flight = { from: camera.current!, to, since: performance.now(), duration };
      redraw();
    },
    [redraw],
  );

  useEffect(() => {
    const area = frame.current!;
    const measure = () => {
      const { width, height } = area.getBoundingClientRect();
      // Hidden, as when the writer has gone to another page, it keeps the size it had.
      if (!width || !height) return;
      size.current = { width, height };
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      Object.assign(canvas.current!, { width: Math.round(width * ratio), height: Math.round(height * ratio) });
      setNarrow(docks(width));
      scene.current.whole = whole().zoom;
      if (scene.current.untouched || !camera.current) camera.current = whole(0, live.current.filter === "unlinked");
      scene.current.refit = true;
      redraw();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [whole, redraw]);

  // Where the panels float, so no title is drawn under one. They come and go with what is picked and shown.
  useEffect(() => {
    const box = frame.current!.getBoundingClientRect();
    scene.current.covers = [...panels.current!.querySelectorAll("[data-map-cover], [data-map-covers] > *"), ...(detailsOpen ? document.querySelectorAll("[data-side-panel]") : [])].map((panel) => {
      const { left, top, right, bottom } = panel.getBoundingClientRect();
      return [left - box.left - 4, top - box.top - 4, right - box.left + 4, bottom - box.top + 4];
    });
    scene.current.refit = true;
    redraw();
  });

  /** The node under a point of the window, if any: the nearest whose edge is within a little of it. */
  const hit = useCallback((event: { clientX: number; clientY: number }, slack: number): PlacedItem | null => {
    const [view, box] = [camera.current, frame.current?.getBoundingClientRect()];
    if (!view || !box) return null;
    const { items, hidden, display } = live.current;
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    let [best, nearest] = [null as PlacedItem | null, slack];
    for (const item of items) {
      if (hidden[item.index]) continue;
      const away = Math.hypot(item.x * view.zoom + view.x - x, item.y * view.zoom + view.y - y) - reachOf(item, view.zoom, display.size);
      if (away < nearest) [best, nearest] = [item, away];
    }
    return best;
  }, []);

  const point = useCallback(
    (item: PlacedItem | null) => {
      if (scene.current.hovered === item) return;
      scene.current.hovered = item;
      surface.current?.style.setProperty("cursor", item ? "pointer" : "");
      relight();
    },
    [relight],
  );

  /** Moves the graph, and draws it back if it must, so an item and what it is linked to are clear of the card. */
  const show = useCallback(
    (item: PlacedItem, to: Camera = camera.current!, duration = step) => {
      const { width, height } = size.current;
      const docked = docks(width);
      // The room left by the panels, less what a title takes beside a node.
      const room = { left: 70, top: 92, right: (docked ? 12 : panelWidth() + 24) + 70, bottom: (docked ? (card.current?.offsetHeight ?? height * sheetShare) : 36) + 36 };
      const [wide, tall] = [width - room.left - room.right, height - room.top - room.bottom];
      const boxOf = (around: PlacedItem[]) => {
        const [left, top] = [Math.min(...around.map((one) => one.x - one.r)), Math.min(...around.map((one) => one.y - one.r))];
        return { left, top, wide: Math.max(...around.map((one) => one.x + one.r)) - left, tall: Math.max(...around.map((one) => one.y + one.r)) - top };
      };
      // A pick never changes the zoom: the graph only slides, as little as it must, to bring the item clear of the panels.
      const [box, zoom] = [boxOf([item]), to.zoom];
      const within = (from: number, long: number, least: number, room: number) =>
        long > room ? least + (room - long) / 2 - from : from < least ? least - from : from + long > least + room ? least + room - long - from : 0;
      let [x, y] = [to.x, to.y];
      x += within(box.left * zoom + x, box.wide * zoom, room.left, wide);
      y += within(box.top * zoom + y, box.tall * zoom, room.top, tall);
      if (to !== camera.current || x !== to.x || y !== to.y) go({ zoom, x, y }, duration);
    },
    [go],
  );
  /**
   * Picks an item. One linked to the item picked before it is a step on from
   * it, and the path walked is kept; one already on the path goes back to it;
   * any other starts a new path.
   */
  const pick = useCallback(
    (item: PlacedItem, to?: Camera, duration?: number) => {
      setTrail((was) => {
        const at = was.indexOf(item.id);
        if (at >= 0) return was.slice(0, at + 1);
        return byId.get(was[was.length - 1] ?? "")?.near.includes(item) ? [...was, item.id] : [item.id];
      });
      // Beside the graph on a computer; a phone has its own sheet at the foot, which leaves the graph in use.
      if (!docks(size.current.width)) showPanel(panelName);
      show(item, to, duration);
    },
    [byId, show],
  );
  /** Lets go of what is picked, and puts its details away. */
  const drop = useCallback(() => {
    setTrail([]);
    showPanel(null);
  }, []);
  // Leaving the graph puts the details away, so they are not standing open and empty on the way back.
  useLayoutEffect(() => () => showPanel(null), []);
  const detailsOpen = usePanel() === panelName;
  function strengthen(next: Filter | null) {
    setChosen(next);
    keep(filterKey, next ?? "");
    // On a phone what has no link is off the sides as the graph opens.
    if (next === "unlinked" && narrow) go(whole(0, true));
  }

  const startLink = useCallback((item: PlacedItem) => {
    setLinking(item.id);
    setAimed(null);
    setFocused(null);
    scene.current.aim = null;
    frame.current?.focus({ preventScroll: true });
  }, []);
  const stopLink = useCallback(() => {
    setLinking(null);
    setAimed(null);
    scene.current.aim = null;
    surface.current?.style.setProperty("cursor", "");
  }, []);
  /** Links the two, or says why not and waits for another. */
  const linkTo = useCallback(
    (from: PlacedItem, to: PlacedItem) => {
      if (to.id === from.id) return;
      // Off any field, so Mod-Z is the graph's.
      frame.current?.focus({ preventScroll: true });
      if (refusal(from, to)) return setAimed(to.id);
      stopLink();
      // A phone's sheet would come back under the toast that offers the undo.
      if (narrow) setTrail([]);
      onLink(from, to);
    },
    [narrow, onLink, stopLink],
  );
  /** While a link is being made, what is picked is its other end. */
  const pickOrLink = useCallback((item: PlacedItem) => (linking ? linkTo(linking, item) : pick(item)), [linking, linkTo, pick]);
  const focusOn = useCallback(
    (item: PlacedItem) => {
      stopLink();
      setFocused(item.id);
    },
    [stopLink],
  );

  function choose(deep: Depth) {
    setDepth(deep);
    keep(depthKey, String(deep));
  }
  function set(next: Display) {
    setDisplay(next);
    keep(displayKey, JSON.stringify(next));
  }

  /** Search takes the graph to an item, close enough to read it and what is round it. */
  function fly(item: PlacedItem) {
    if (linking) return linkTo(linking, item);
    const { width, height } = size.current;
    const zoom = Math.min(closest, Math.max(camera.current!.zoom, scene.current.whole * 2 ** reading));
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

  const zoomBy = useCallback(
    (by: number) => {
      const { width, height } = size.current;
      const { x, y, zoom } = scene.current.flight?.to ?? camera.current!;
      const next = Math.min(closest, Math.max(least(), zoom * by));
      go({ zoom: next, x: width / 2 - ((width / 2 - x) / zoom) * next, y: height / 2 - ((height / 2 - y) / zoom) * next }, step);
    },
    [go],
  );

  // The wheel zooms about the pointer, as Obsidian's does, and a pinch on a trackpad the same.
  useEffect(() => {
    const area = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const state = scene.current;
      const [view, box] = [camera.current, area.getBoundingClientRect()];
      if (!view) return;
      const lines = event.deltaMode === 1 ? 16 : 1;
      const from = state.zoomTo?.zoom ?? view.zoom;
      const zoom = Math.min(closest, Math.max(least(), from * Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.0022))));
      [state.flight, state.untouched] = [null, false];
      state.zoomTo = { zoom, x: event.clientX - box.left, y: event.clientY - box.top };
      // The graph moving under a still pointer is not the pointer resting on a node.
      point(null);
      redraw();
    };
    area.addEventListener("wheel", wheel, { passive: false });
    return () => area.removeEventListener("wheel", wheel);
  }, [point, redraw]);

  /** Where a pointer is on the graph itself. */
  const placeOf = (event: { clientX: number; clientY: number }) => {
    const [view, box] = [camera.current!, surface.current!.getBoundingClientRect()];
    return { x: (event.clientX - box.left - view.x) / view.zoom, y: (event.clientY - box.top - view.y) / view.zoom };
  };
  /** The handle under a mouse, unless another node is there too. */
  function handleUnder(event: { clientX: number; clientY: number }): Handle | null {
    const [{ handle }, view, box] = [scene.current, camera.current, surface.current!.getBoundingClientRect()];
    if (!handle || !view || linking) return null;
    const { x, y } = handleAt(handle, view, display.size);
    if (Math.hypot(event.clientX - box.left - x, event.clientY - box.top - y) > handleHit) return null;
    const under = hit(event, 0);
    return under && under !== handle.item ? null : handle;
  }
  /** The two ends of the line under the pointer, if one is drawn there. */
  function lineUnder(event: { clientX: number; clientY: number }): Ends | null {
    const [state, view, box] = [scene.current, camera.current, surface.current!.getBoundingClientRect()];
    if (!view) return null;
    const [px, py] = [event.clientX - box.left, event.clientY - box.top];
    const inward = stepsIn(view.zoom, state.whole);
    let [found, nearest] = [null as Ends | null, lineHit];
    for (let at = 0; at < links.from.length; at += 1) {
      const [a, b] = [items[links.from[at]], items[links.to[at]]];
      if (hidden[a.index] || hidden[b.index] || (!state.light?.links[at] && lineLook(links.weight[at], inward).tone < 0.05)) continue;
      const [ax, ay, dx, dy] = [a.x * view.zoom + view.x, a.y * view.zoom + view.y, (b.x - a.x) * view.zoom, (b.y - a.y) * view.zoom];
      const along = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      const away = Math.hypot(ax + along * dx - px, ay + along * dy - py);
      if (away < nearest) [found, nearest] = [[a, b], away];
    }
    return found;
  }
  /** Brings the end of the link being drawn to the pointer, and says what it is over. Gives the node there if it will take it. */
  function aimAt(event: React.PointerEvent, fromId: string): PlacedItem | null {
    const box = surface.current!.getBoundingClientRect();
    const from = byId.get(fromId);
    const under = hit(event, 10);
    const over = under && under !== from ? under : null;
    const to = from && over && !refusal(from, over) ? over : null;
    scene.current.aim = { x: event.clientX - box.left, y: event.clientY - box.top, to };
    setAimed(over?.id ?? null);
    point(over);
    surface.current!.style.setProperty("cursor", over && !to ? "not-allowed" : "crosshair");
    redraw();
    return to;
  }
  function down(event: React.PointerEvent) {
    const state = scene.current;
    state.mouse = event.pointerType === "mouse";
    pressedBy.current = event.pointerType;
    if (!camera.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    [state.flight, state.zoomTo] = [null, null];
    window.clearTimeout(state.holding);
    if (state.pointers.size === 2) {
      // A second finger: whatever the first was doing, the two now pinch.
      letGo();
      const [one, other] = [...state.pointers.values()];
      state.gesture = { kind: "pinch", apart: Math.hypot(one.x - other.x, one.y - other.y), zoom: camera.current.zoom };
      return;
    }
    const item = hit(event, event.pointerType === "mouse" ? 4 : 12);
    const start = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    const at = placeOf(event);
    const handle = event.pointerType === "mouse" && handleUnder(event);
    if (handle) {
      state.gesture = { kind: "link", ...start, from: handle.item, to: null };
      return;
    }
    if (!item || event.pointerType !== "mouse") {
      // A finger pans wherever it lands. Kept still on a node, it takes hold of the node instead, and the node says so.
      state.gesture = { kind: "pan", ...start, from: camera.current, over: item };
      if (item) {
        state.holding = window.setTimeout(() => {
          const [sim, gesture] = [state.sim, state.gesture];
          if (!sim || gesture?.kind !== "pan" || gesture.id !== start.id || gesture.moved) return;
          // Held, and shown as held, but not yet moved: the simulation is left asleep until the finger drags, so a hold alone moves and saves nothing.
          state.gesture = { kind: "node", ...start, item, dx: item.x - at.x, dy: item.y - at.y };
          state.held = item;
          navigator.vibrate?.(8);
          relight();
        }, holdTime);
      }
    } else state.gesture = { kind: "node", ...start, item, dx: item.x - at.x, dy: item.y - at.y };
  }
  function take(sim: Sim, item: PlacedItem) {
    grab(sim, item.index);
    scene.current.hovered = item;
    surface.current!.style.setProperty("cursor", "grabbing");
    relight();
  }
  /** Lets go of a node that was held: the springs take it from there. */
  function letGo() {
    const sim = scene.current.sim;
    if (scene.current.held) {
      scene.current.held = null;
      relight();
    }
    if (!sim || sim.grip < 0) return;
    release(sim);
    surface.current?.style.setProperty("cursor", "");
    relight();
  }
  function move(event: React.PointerEvent) {
    const state = scene.current;
    const [view, sim, gesture] = [camera.current, state.sim, state.gesture];
    if (!view || !sim) return;
    if (!gesture) {
      if (event.pointerType !== "mouse") return;
      state.mouse = true;
      if (state.marked) {
        state.marked = null;
        redraw();
      }
      if (linking) return void aimAt(event, linking.id);
      const handle = handleUnder(event);
      point(handle ? handle.item : hit(event, 4));
      surface.current!.style.setProperty("cursor", handle ? "crosshair" : state.hovered ? "pointer" : "");
      surface.current!.title = handle ? "Drag to a note to link it" : "";
      return;
    }
    if (!state.pointers.has(event.pointerId)) return;
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (gesture.kind === "pinch") {
      const [one, other] = [...state.pointers.values()];
      if (!other) return;
      const box = surface.current!.getBoundingClientRect();
      const [x, y] = [(one.x + other.x) / 2 - box.left, (one.y + other.y) / 2 - box.top];
      const zoom = Math.min(closest, Math.max(least(), (gesture.zoom * Math.hypot(one.x - other.x, one.y - other.y)) / gesture.apart));
      camera.current = { zoom, x: x - ((x - view.x) / view.zoom) * zoom, y: y - ((y - view.y) / view.zoom) * zoom };
      state.untouched = false;
      return redraw();
    }
    if (gesture.id !== event.pointerId) return;
    const far = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    // Nothing follows until the pointer has really moved: a press or a hold is not a drag.
    if (!gesture.moved && far < slop[event.pointerType === "mouse" ? "mouse" : "touch"]) return;
    const began = !gesture.moved;
    gesture.moved = true;
    window.clearTimeout(state.holding);
    if (gesture.kind === "link") {
      if (began) startLink(gesture.from);
      gesture.to = aimAt(event, gesture.from.id);
      return;
    }
    if (gesture.kind === "pan") {
      camera.current = { zoom: view.zoom, x: gesture.from.x + event.clientX - gesture.x, y: gesture.from.y + event.clientY - gesture.y };
      state.untouched = false;
      surface.current!.style.setProperty("cursor", "grabbing");
    } else {
      // The node is where the pointer is, with no easing: its neighbours follow on their springs.
      const at = placeOf(event);
      if (sim.grip < 0) take(sim, gesture.item);
      [sim.gripX, sim.gripY] = [at.x + gesture.dx, at.y + gesture.dy];
    }
    redraw();
  }
  function up(event: React.PointerEvent) {
    const state = scene.current;
    state.pointers.delete(event.pointerId);
    window.clearTimeout(state.holding);
    const gesture = state.gesture;
    if (!gesture) return;
    if (gesture.kind === "pinch") {
      if (!state.pointers.size) state.gesture = null;
      return;
    }
    if (gesture.id !== event.pointerId) return;
    state.gesture = null;
    if (gesture.kind === "link") {
      if (event.type === "pointercancel") stopLink();
      // Pressed and not dragged: the next node picked is the other end.
      else if (!gesture.moved) startLink(gesture.from);
      else if (gesture.to) linkTo(byId.get(gesture.from.id) ?? gesture.from, gesture.to);
      else stopLink();
      return;
    }
    letGo();
    // The node may have left the pointer behind, or been carried to another.
    if (gesture.moved || event.pointerType !== "mouse") point(event.pointerType === "mouse" && event.type === "pointerup" ? hit(event, 4) : null);
    surface.current?.style.setProperty("cursor", state.hovered ? "pointer" : "");
    if (gesture.moved || event.type === "pointercancel") return;
    // A press that did not move: on a node it picks it, on the ground it lets go of what was picked.
    if (gesture.kind === "pan" && gesture.over) pickOrLink(gesture.over);
    else if (gesture.kind === "node") {
      // A finger that took hold and let go without moving has done nothing.
      if (event.pointerType === "mouse") pickOrLink(gesture.item);
    } else if (!linking) drop();
  }

  /** A right click on a node or a line opens its menu, and is no drag. A finger held on one has taken hold of it instead. */
  function askFor(event: React.MouseEvent) {
    const item = hit(event, 4);
    if (pressedBy.current === "touch") {
      if (item) event.preventDefault();
      return false;
    }
    const line = item ? null : lineUnder(event);
    if (!item && !line) return false;
    letGo();
    const { current: state } = scene;
    state.gesture = null;
    state.pointers.clear();
    setAsked(item ? { item } : line && { line });
    state.marked = line;
    redraw();
    return true;
  }
  function menuOf(): MenuGroups {
    if (!asked) return [];
    if ("line" in asked) {
      const [a, b] = asked.line;
      const remove = { id: "remove", label: "Remove link", icon: <UnlinkIcon aria-hidden="true" />, removes: true, onSelect: () => onUnlink(a, b) };
      if (!tied(a, b)) return [[remove]];
      // This line is a primitive's source, or what an essay written in Hone uses: each is changed where it was set.
      const holder = [a, b].find((one) => one.piece) ?? (a.sourceId === b.id ? a : b);
      const label = holder.piece ? "Change this in the essay" : "Change its source on its page";
      return [[{ id: "open", label, icon: <ArrowUpRightIcon aria-hidden="true" />, onSelect: () => router.push(holder.href) }]];
    }
    const { item } = asked;
    return [
      [
        { id: "open", label: "Open", icon: <ArrowUpRightIcon aria-hidden="true" />, onSelect: () => router.push(item.href) },
        { id: "details", label: "Show details", icon: <PanelRightIcon aria-hidden="true" />, onSelect: () => pick(item) },
        { id: "focus", label: "Focus", icon: <FocusIcon aria-hidden="true" />, onSelect: () => focusOn(item) },
      ],
      item.piece ? [] : [{ id: "link", label: "Link to…", icon: <WaypointsIcon aria-hidden="true" />, onSelect: () => startLink(item) }],
      linkActions(item.href),
    ];
  }

  // Escape goes back one step: out of a link being made, then out of the focus view, then off the item picked, then off the tag, then off the filter.
  const backToGraph = useCallback(() => {
    focusCard.current = true;
    setFocused(null);
  }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isEditable(event.target)) return;
      // Not while the page is kept, hidden, behind another, nor under a dialog.
      if (!frame.current?.offsetParent || overGraph()) return;
      if (linkingId) {
        scene.current.gesture = null;
        return stopLink();
      }
      if (focusedId) return backToGraph();
      if (pickedId) {
        // Back one step of the path walked, and off the item when there is none.
        const back = byId.get(trail[trail.length - 2] ?? "");
        setTrail(trail.slice(0, -1));
        if (back) show(back);
        else showPanel(null);
      } else if (tagId) setTag(null);
      else if (filter) {
        setChosen(null);
        keep(filterKey, "");
      }
      else return;
      frame.current.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [linkingId, stopLink, focusedId, pickedId, tagId, filter, backToGraph, trail, byId, show]);

  function press(event: React.KeyboardEvent) {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey) return;
    const pan = { ArrowLeft: [120, 0], ArrowRight: [-120, 0], ArrowUp: [0, 120], ArrowDown: [0, -120] }[event.key];
    const { x, y, zoom } = scene.current.flight?.to ?? camera.current!;
    if (pan) go({ zoom, x: x + pan[0], y: y + pan[1] }, step);
    else if (event.key === "+" || event.key === "=") zoomBy(stride);
    else if (event.key === "-") zoomBy(1 / stride);
    else return;
    event.preventDefault();
  }

  const control = narrow ? "tap" : "sm";
  const zoomPill = (
    <ZoomPill
      percent={percent}
      onZoom={zoomBy}
      onFit={() => {
        go(whole(detailsOpen ? panelWidth() : 0, filter === "unlinked"));
        scene.current.untouched = !detailsOpen;
      }}
      size={control}
    />
  );
  const cardProps = (item: PlacedItem) => ({
    ref: card,
    item,
    tags: tags.filter((one) => item.tagIds.includes(one.id)).sort((a, b) => a.name.localeCompare(b.name)),
    size: control,
    onTag: (one: GraphTag) => setTag(one.id),
    onFocus: () => focusOn(item),
    onLink: item.piece ? undefined : () => startLink(item),
    depth,
    onDepth: choose,
    shared,
    trail: walked,
    onPick: pickOrLink,
    onEndTrail: () => setTrail([item.id]),
  } as const);
  return (
    <div
      ref={frame}
      tabIndex={0}
      role="group"
      aria-label="Graph of your sources, primitives and atomic essays. Arrow keys move it, plus and minus zoom, and F finds an item. Its details have Link to…, and the next item picked or found is linked to it."
      onKeyDown={press}
      data-map
      className="absolute inset-0 overflow-hidden bg-graph-board outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <WithMenu
        label={!asked ? "More" : "item" in asked ? `More for ${asked.item.title}` : `More for the line between ${asked.line[0].title} and ${asked.line[1].title}`}
        groups={menuOf()}
        asks={askFor}
      >
        <div
          ref={surface}
          inert={focused !== null}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => {
            if (scene.current.gesture) return;
            scene.current.aim = null;
            point(null);
            redraw();
          }}
          className={cn("absolute inset-0 touch-none transition-opacity duration-200 select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none]", focused && "opacity-0")}
        >
          <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
        </div>
      </WithMenu>

      <div ref={panels} inert={focused !== null} className={cn("pointer-events-none absolute inset-0 transition-opacity duration-200", focused && "opacity-0")}>
        {/* The graph's one cluster of controls: find, layers, and on a computer the zoom, which a phone keeps by the thumb. It stops short of the open details. */}
        <div data-map-covers className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2 md:details-open:end-[calc(var(--container-details)+0.75rem)]">
          <MapSearch items={items} tags={tags} onPick={fly} onTag={(one) => setTag(one.id)} />
          <LayersMenu items={items} off={off} onOff={setOff} filter={filter} onFilter={strengthen} display={display} onDisplay={set} size={control} />
          {!narrow && zoomPill}
          {tag && (
            <FilterPill name={`#${tag.name}`} count={items.filter((item) => item.tagIds.includes(tag.id)).length} clear={`Stop showing ${tag.name}`} onClear={() => setTag(null)} size={control} />
          )}
          {filter && (
            <FilterPill
              name={filterLabels[filter]}
              count={items.filter((item) => passes(filter, item)).length}
              clear={`Stop showing ${filterLabels[filter].toLowerCase()}`}
              onClear={() => strengthen(null)}
              size={control}
            />
          )}
          <div role="status" className="min-w-0">
            {linking && <LinkPill from={linking.title} to={aimed?.title ?? null} refused={aimed && refusal(linking, aimed)} onCancel={stopLink} size={control} />}
          </div>
        </div>
        {narrow && (
          <div data-map-cover className={cn("absolute end-3 bottom-[calc(max(1.5rem,var(--safe-bottom))+var(--foot-room))]", pickedShown && !linking && "hidden")}>
            {zoomPill}
          </div>
        )}
        {narrow && pickedShown && !linking && (
          // On a phone it is a sheet at the foot of the screen, by the thumb.
          <ItemCard {...cardProps(pickedShown)} onClose={drop} className="absolute inset-x-0 bottom-0 z-10 max-h-1/2 rounded-t-2xl rounded-b-none pb-[max(var(--spacing-step-4),env(safe-area-inset-bottom))]" />
        )}
      </div>
      {!narrow && (
        <SidePanel name={panelName} title="Details">
          {pickedShown ? <ItemCard {...cardProps(pickedShown)} /> : <p className="text-ui text-pretty text-muted-foreground">Pick an item on the graph to see what it is tied to.</p>}
        </SidePanel>
      )}

      {focused && (
        <FocusView
          item={focused}
          size={items.length}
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
