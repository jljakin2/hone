import { type RefObject, useLayoutEffect, useRef } from "react";

// How a thing done shows where it went (decision 0065). The page changes at
// once, as it would with no motion, and what moves is laid over it: a flying
// copy of a title that no pointer, key or screen reader can reach, and rows
// that slide from where they were to where they already are. Nothing waits for
// any of it. The times and curves are tokens in globals.css.

type Point = { x: number; y: number };
/** All of it; with motion turned down, fades and nothing that travels; from the keyboard, none. */
type Mode = "travel" | "fade" | "none";
type Find = () => Element | null | undefined;

// Where the pointer last went down, or null when the last thing used was a key.
let pressed: Point | null = null;

if (typeof window !== "undefined") {
  const root = document.documentElement;
  window.addEventListener(
    "pointerdown",
    (event) => {
      pressed = { x: event.clientX, y: event.clientY };
      delete root.dataset.byKey;
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      // Held for a click, as in Shift and a click.
      if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
      pressed = null;
      // For what CSS moves: the `by-key` variant in globals.css.
      if (root.dataset.byKey === undefined) root.dataset.byKey = "";
    },
    true,
  );
}

/** How the thing being done now may move. Read it as it is done, not once the server has answered. */
export function motionNow(): Mode {
  if (!pressed || typeof Element.prototype.animate !== "function") return "none";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "fade" : "travel";
}

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** A curve from globals.css. */
export const curve = (name: "land" | "travel") => token(`--ease-${name}`);

/** A time from globals.css, in milliseconds, however the build has written it. */
export function pace(name: "pace" | "pace-pass" | "pace-moment") {
  const time = token(`--${name}`);
  return Number.parseFloat(time) * (time.endsWith("ms") ? 1 : 1000);
}

// The widest a flying title is, as `max-w-72` below.
const widest = 288;

/** The middle of what an element says, which can be far from the middle of the element: a row's link runs the row's width. */
function middle(element: Element): Point {
  const box = element.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(element);
  const words = range.getBoundingClientRect();
  const { left, width } = words.width ? words : box;
  return { x: left + Math.min(width, box.width, widest) / 2, y: box.top + box.height / 2 };
}

const inView = (box: DOMRect) => box.height > 0 && box.bottom > 0 && box.top < window.innerHeight;

/** The first of these on the screen. Pages the router keeps for Back are in the document too, not drawn. */
export const onScreen = (selector: string) => [...document.querySelectorAll(selector)].find((one) => inView(one.getBoundingClientRect()));

/** The bar's line about the last thing done, where its Undo is. */
export const statusLine = () => onScreen("[data-page-bar] [data-said]") ?? onScreen("[data-page-bar]");

/** A place in the sidebar, or the bar's line where the sidebar is not on the screen. */
export const sidebarPlace = (href: string) => onScreen(`[data-place="${href}"]`) ?? statusLine();

/** A copy of a title that flies between two points and is gone. Its words are drawn by CSS, so they are never found, read out or copied. */
function fly(name: string, from: Point, to: Point) {
  if (!name) return;
  const copy = document.createElement("div");
  copy.dataset.flight = name;
  copy.ariaHidden = "true";
  copy.inert = true;
  copy.className =
    "pointer-events-none fixed start-0 top-0 z-50 max-w-72 truncate rounded-md bg-popover px-step-2 py-step-1 text-ui text-popover-foreground shadow-md ring-1 ring-foreground/10 after:content-[attr(data-flight)]";
  document.body.append(copy);
  const at = ({ x, y }: Point) => `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  const flight = copy.animate(
    [{ transform: at(from) }, { opacity: 1, offset: 0.7 }, { transform: at(to), opacity: 0 }],
    { duration: pace("pace"), easing: curve("travel"), fill: "both" },
  );
  flight.onfinish = flight.oncancel = () => copy.remove();
}

/** Flies a title from where the pointer pressed to a place on the page, once the page has drawn it. */
export function sendTo(name: string, to: Find) {
  const from = pressed;
  if (!from || motionNow() !== "travel") return;
  requestAnimationFrame(() => {
    const place = to();
    if (place) fly(name, from, middle(place));
  });
}

/** Lifts a title off the page as it is now. What comes back flies it to where it went, once that is there. */
export function lift(title: HTMLTextAreaElement | null | undefined): (to: Find) => void {
  if (!title || motionNow() !== "travel") return () => {};
  const name = title.value;
  const from = middle(title);
  return (to) =>
    requestAnimationFrame(() => {
      const place = to();
      if (place) fly(name, from, middle(place));
    });
}

type Moving = {
  /** Where what leaves goes, given when something does: a row that comes to fill its place does not fly. Left out, it is simply gone. */
  to?: Find;
  /** False where what arrives was not pressed for just now, so it lands without flying. */
  flies?: boolean;
};
type Was = { box: DOMRect; name: string; title: Point };
type Before = { how: Moving; mode: Mode; from: Point | null; at: number; path: string; places: Map<Element, Was> };

/** The lists on the page now. */
const lists = new Set<(before: Omit<Before, "places">) => void>();
/** The page whose list went with its last row, as an empty one says so in its place. */
let emptied: string | null = null;
/** A change noted there: the list it brings back was not on the page to note it. */
let returning: Omit<Before, "places"> | null = null;

/** Call it just before a list is changed by something the writer did, and the change is shown. Without it a list only changes. */
export function aboutToMove(how: Moving = {}) {
  const path = window.location.pathname;
  const noted = { how, mode: motionNow(), from: pressed, at: performance.now(), path };
  returning = emptied === path && noted.mode !== "none" ? noted : null;
  emptied = null;
  if (noted.mode !== "none") for (const note of lists) note(noted);
}

const marks = "[data-row], [data-moves]";
// A heading over rows (`data-moves="still"`) closes up with them, but it is not what came or went.
const isThing = (one: Element) => !one.matches("[data-moves=still]");
const titleOf = (one: Element) => one.querySelector("[data-row-link], a") ?? one;
// More than these at once is a crowd: the rest fade.
const most = 3;
/** A change drawn later than this is not the one it was noted for. */
const lasts = 1000;

const running = new WeakMap<Element, Animation>();

function animate(element: Element, frames: Keyframe[]) {
  running.get(element)?.cancel();
  running.set(element, element.animate(frames, { duration: pace("pace"), easing: curve("land") }));
}

/** Something new, landing where it is. */
export function arrive(element: Element, mode: Mode) {
  if (mode === "none") return;
  animate(element, mode === "fade" || element instanceof SVGElement ? [{ opacity: 0 }, {}] : [{ opacity: 0, transform: "scale(0.96)" }, {}]);
}

/** Flies what has left a list to where it went. */
function flyOff({ how, mode }: Before, gone: [Element, Was][]) {
  const to = mode === "travel" && how.to?.();
  if (!to) return;
  const end = middle(to);
  for (const [, was] of gone.filter(([one, was]) => isThing(one) && inView(was.box)).slice(0, most)) fly(was.name, was.title, end);
}

/** Shows what has changed in a list since `before`. False while nothing has. */
function settle(root: Element, before: Before): boolean {
  const { how, mode, from, at, places } = before;
  if (performance.now() - at > lasts) return true;
  const now = [...root.querySelectorAll(marks)];
  const come = now.filter((one) => !places.has(one));
  const gone = [...places].filter(([one]) => !root.contains(one));
  if (!come.length && !gone.length) return false;
  if (mode === "fade") {
    for (const one of come) arrive(one, mode);
    return true;
  }

  // Caught in the middle of a move, a row goes on from where it is seen. All are read before any is moved.
  for (const one of now) running.get(one)?.cancel();
  const boxes = new Map(now.map((one) => [one, one.getBoundingClientRect()]));

  for (const [one, was] of places) {
    const box = boxes.get(one);
    if (!box || !(inView(box) || inView(was.box))) continue;
    const x = was.box.left - box.left;
    const y = was.box.top - box.top;
    if ((x || y) && Math.abs(y) < window.innerHeight) animate(one, [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }]);
  }

  const seen = come.filter((one) => inView(boxes.get(one)!));
  const flying = from && !how.to && how.flies !== false ? seen.filter(isThing).slice(0, most) : [];
  for (const one of seen) arrive(one, flying.includes(one) ? "fade" : mode);
  for (const one of flying) fly(titleOf(one).textContent, from!, middle(titleOf(one)));
  flyOff(before, gone);
  return true;
}

/**
 * For a list whose rows (`data-row`) or parts (`data-moves`) come and go: what
 * leaves flies to where it went, what comes flies from where the writer
 * pressed, and the rest close up. Only for a change noted with `aboutToMove`, so
 * loading, searching, sorting and turning a page move nothing.
 */
export function useMoves(root: RefObject<HTMLElement | null>) {
  const before = useRef<Before | null>(null);
  useLayoutEffect(() => {
    const note = (noted: Omit<Before, "places">) => {
      if (!root.current) return;
      const places = new Map<Element, Was>();
      for (const one of root.current.querySelectorAll(marks)) {
        const box = one.getBoundingClientRect();
        const title = titleOf(one);
        places.set(one, { box, name: title.textContent, title: inView(box) ? middle(title) : { x: 0, y: 0 } });
      }
      before.current = { ...noted, places };
    };
    lists.add(note);
    if (returning && root.current?.querySelector("[data-row]")) {
      before.current = { ...returning, places: new Map() };
      returning = null;
    }
    return () => {
      lists.delete(note);
      const last = before.current;
      before.current = null;
      if (!last?.how.to || performance.now() - last.at > lasts) return;
      // The list may have gone with its last row, or with its page: the page says which once it is drawn.
      requestAnimationFrame(() => {
        if (window.location.pathname !== last.path) return;
        emptied = last.path;
        flyOff(last, [...last.places]);
      });
    };
  }, [root]);
  // After every drawing, as only the page knows which one holds the change.
  useLayoutEffect(() => {
    if (before.current && root.current && settle(root.current, before.current)) before.current = null;
  });
}

// What is on its way to a page, or to a part of one, that has not drawn it yet.
let expected: { id: string; mode: Mode; from: Point | null; at: number } | null = null;
/** How long the server may take to send it. */
const waits = 5000;

/** Something done now will show under this name once the server has sent it. */
export function expectOn(id: string) {
  const mode = motionNow();
  expected = mode === "none" ? null : { id, mode, from: pressed, at: performance.now() };
}

/** Whether what has just been drawn was expected, and how it may move. Asked once: after that it is not. */
export function expectedNow(id: string) {
  if (expected?.id !== id) return null;
  const { mode, from, at } = expected;
  expected = null;
  return performance.now() - at < waits ? { mode, from } : null;
}

/** Flies a title from where the writer pressed to an element just drawn, if it was expected. */
export function land(id: string, title: HTMLTextAreaElement | null | undefined) {
  if (!title) return;
  const due = expectedNow(id);
  if (due?.mode === "travel" && due.from) fly(title.value, due.from, middle(title));
}
