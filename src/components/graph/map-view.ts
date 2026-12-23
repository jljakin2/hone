import type { Filter, PlacedItem } from "@/lib/graph/graph";
import { type Land, tintCount } from "@/lib/graph/land";
import { clearOfPanels, type Label, type LabelSet, type Level, levelOf, type Measure, placeLabels, type Rect, stepOf, type TagSpot, tagSpots } from "@/lib/graph/labels";

import { type Camera, colourNames, type Colours, drawMap, type Look } from "./draw";

export const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// How long a name takes to appear, and the map to step back behind the focus view.
const fadeIn = 140;
const stepBack = 200;

export type Hit =
  | { type: "item"; item: PlacedItem }
  | { type: "region"; region: number }
  | { type: "tag"; spot: TagSpot };

type Asked = { selected: PlacedItem | null; hovered: PlacedItem | null; filter: Filter; quiet: boolean };

/**
 * The map on its canvas. It lives outside React, since it draws on every frame
 * of a pan: React tells it what is picked and filtered, the camera tells it
 * where it is, and it draws once per frame at most.
 */
export class MapView {
  camera: Camera = { x: 0, y: 0, zoom: 1 };
  width = 0;
  height = 0;
  /** Called before each frame, for what floats over the map to follow it. */
  onFrame: (view: MapView) => void = () => {};
  /** Where the panels over the map are, in the window. No name goes under one. */
  panels: () => Rect[] = () => [];

  private ctx: CanvasRenderingContext2D;
  private asked: Asked = { selected: null, hovered: null, filter: "everything", quiet: false };
  private colours!: Colours;
  private font!: string;
  private ground!: ReturnType<Look["survey"]>;
  private tints: Map<string | null, number>;
  private spots: TagSpot[];
  private links: [PlacedItem, PlacedItem][];
  private sets = new Map<string, LabelSet>();
  private widths = new Map<string, number>();
  private current: LabelSet | null = null;
  private drawn: { labels: Label[]; bare: Set<string> } = { labels: [], bare: new Set() };
  private appeared = new Map<string, number>();
  // How far the map has stepped back behind the focus view, and since when.
  private back = { from: 0, to: 0, since: 0 };
  private frame = 0;
  private idle = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    readonly items: PlacedItem[],
    readonly land: Land<PlacedItem>,
    private tagName: (id: string) => string,
    private drawing: Look,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.tints = new Map(land.regions.map((region, index) => [region.id, land.tints[index]]));
    this.spots = tagSpots(land);
    this.links = items.flatMap((item) => item.near.filter((other) => item.id < other.id).map((other): [PlacedItem, PlacedItem] => [item, other]));
    this.readTheme();
  }

  /** Reads the design tokens and the font off the page: again whenever the theme changes or the font arrives. */
  readTheme() {
    const style = getComputedStyle(this.canvas);
    const token = (name: string) => style.getPropertyValue(name).trim();
    const byTint = (name: string) => Array.from({ length: tintCount + 1 }, (_, tint) => token(`--map-${name}-${tint}`) || token(`--map-${name}-0`));
    this.colours = {
      ...(Object.fromEntries(colourNames.map((name) => [name, token(`--map-${name}`)])) as Pick<Colours, (typeof colourNames)[number]>),
      land: byTint("land"),
      deep: byTint("deep"),
      note: byTint("note"),
    };
    this.ground = this.drawing.survey(this.land, this.colours);
    this.font = style.fontFamily;
    this.widths.clear();
    this.sets.clear();
    this.current = null;
    this.request();
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(width * sharp);
    this.canvas.height = Math.round(height * sharp);
    this.ctx.setTransform(sharp, 0, 0, sharp, 0, 0);
    this.draw();
  }

  look(camera: Camera) {
    this.camera = camera;
    this.request();
  }

  ask(change: Partial<Asked>) {
    const quiet = change.quiet ?? this.asked.quiet;
    if (quiet !== this.asked.quiet) this.back = { from: this.backNow(), to: quiet ? 1 : 0, since: performance.now() };
    this.asked = { ...this.asked, ...change };
    this.request();
  }

  get level(): Level {
    return levelOf(stepOf(this.camera.zoom));
  }

  toScreen({ x, y }: { x: number; y: number }) {
    const { camera } = this;
    return { x: x * camera.zoom + camera.x, y: y * camera.zoom + camera.y };
  }

  /** What is in the middle of the window: a region, and the tag nearest in it. */
  here(): { region: string; tag: string | null } | null {
    const { camera, width, height, land } = this;
    const [x, y] = [(width / 2 - camera.x) / camera.zoom, (height / 2 - camera.y) / camera.zoom];
    const region = land.regionAt(x, y);
    if (region < 0) return null;
    let tag: TagSpot | null = null;
    let least = Infinity;
    for (const spot of this.spots) {
      const away = Math.hypot(spot.x - x, spot.y - y);
      if (spot.region === region && spot.count > 2 && away < least) [least, tag] = [away, spot];
    }
    return { region: land.regions[region].name, tag: tag && this.tagName(tag.tagId) };
  }

  /** What is at a point in the window: an item's mark or name first, then a tag's or a region's name. */
  hit(x: number, y: number, reach = 12): Hit | null {
    const { current } = this;
    if (!current) return null;
    let nearest: PlacedItem | null = null;
    let least = reach;
    for (const item of current.marks) {
      const spot = this.toScreen(item);
      const size = current.size(item);
      const away = Math.hypot(Math.max(0, Math.abs(spot.x - x) - size.width / 2), Math.max(0, Math.abs(spot.y - y) - size.height / 2));
      if (away < least) [least, nearest] = [away, item];
    }
    if (nearest) return { type: "item", item: nearest };
    for (const label of this.drawn.labels) {
      const spot = this.toScreen(label);
      if (x < spot.x + label.left || x > spot.x + label.right || y < spot.y + label.top || y > spot.y + label.bottom) continue;
      if (label.type === "item") return { type: "item", item: label.item };
      if (label.type === "region") return { type: "region", region: label.region };
      return { type: "tag", spot: this.spots.find((one) => one.tagId === label.tagId && one.region === label.region)! };
    }
    return null;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    cancelIdle(this.idle);
    this.onFrame = () => {};
    this.panels = () => [];
  }

  private measure: Measure = (text, size, weight) => {
    const key = `${weight} ${size} ${text}`;
    let width = this.widths.get(key);
    if (width === undefined) {
      this.ctx.font = `${weight} ${size}px ${this.font}`;
      width = this.ctx.measureText(text).width;
      this.widths.set(key, width);
    }
    return width;
  };

  private setFor(step: number, { selected, filter }: Pick<Asked, "selected" | "filter">): LabelSet {
    const key = `${step} ${filter} ${selected?.id ?? ""}`;
    let set = this.sets.get(key);
    if (!set) {
      const { items, land, spots, tagName, measure } = this;
      set = placeLabels({ step, items, land, spots, tagName, filter, selected, measure, style: this.drawing.style });
      // What is picked changes all day; only the last few hundred are worth keeping.
      if (this.sets.size > 200) this.sets.clear();
      this.sets.set(key, set);
    }
    return set;
  }

  /** Works out the zooms either side while nothing else is going on, so zooming never waits for them. */
  private warm() {
    cancelIdle(this.idle);
    this.idle = whenIdle(() => {
      const step = stepOf(this.camera.zoom);
      const asked = { selected: this.asked.selected, filter: this.asked.filter };
      for (let away = 1; away <= 16; away++) {
        for (const next of [step - away, step + away]) {
          if (next < -16 || next > 14 || this.sets.has(`${next} ${asked.filter} ${asked.selected?.id ?? ""}`)) continue;
          this.setFor(next, asked);
          this.warm();
          return;
        }
      }
    });
  }

  private request() {
    if (!this.frame) this.frame = requestAnimationFrame(() => this.draw());
  }

  private backNow() {
    const { from, to, since } = this.back;
    if (from === to) return to;
    const share = isStill() ? 1 : Math.min(1, (performance.now() - since) / stepBack);
    return from + (to - from) * (1 - (1 - share) ** 3);
  }

  private draw() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (!this.width) return;
    this.onFrame(this);
    const now = performance.now();
    const set = this.setFor(stepOf(this.camera.zoom), this.asked);
    if (set !== this.current) {
      const first = !this.current;
      const appeared = new Map<string, number>();
      const add = (key: string) => appeared.set(key, first ? 0 : (this.appeared.get(key) ?? now));
      for (const label of set.labels) add(label.key);
      for (const item of set.marks) add(`mark:${item.id}`);
      this.appeared = appeared;
      this.current = set;
      this.warm();
    }
    const still = isStill();
    let moving = false;
    const shown = (key: string) => {
      const age = now - (this.appeared.get(key) ?? 0);
      if (still || age >= fadeIn) return 1;
      moving = true;
      return Math.max(0, age / fadeIn);
    };
    const back = this.backNow();
    this.drawn = clearOfPanels(set, (point) => this.toScreen(point), this, this.panels());
    const { camera, width, height, colours, font, ground, items, links, measure } = this;
    const { selected, hovered, filter } = this.asked;
    drawMap(this.ctx, {
      camera, width, height, colours, font, ground, items, links, measure, selected, hovered, filter, set, shown, back,
      level: set.level,
      look: this.drawing,
      tints: this.land.tints,
      tintOf: (regionId) => this.tints.get(regionId) ?? 0,
      ...this.drawn,
    });
    if (moving || back !== this.back.to) this.request();
    else this.back.from = this.back.to;
  }
}

// Safari has no requestIdleCallback.
const whenIdle = (run: () => void): number => (window.requestIdleCallback ? window.requestIdleCallback(run) : window.setTimeout(run, 60));
const cancelIdle = (id: number) => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : window.clearTimeout(id));
