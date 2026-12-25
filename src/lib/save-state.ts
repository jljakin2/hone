// What the app says about saving, in one place (components/saving/save-status.tsx).
// Every way the app saves reports here: the kept stores (lib/kept-store.ts),
// which hold the writer's words on the device until the server has them, and
// the plain actions (components/pieces/attempt.ts), such as placing a card.

/** Where the writer can see a thing that needs them. */
export type Place = { href?: string };

export type SaveCounts = {
  /** Changes on their way: typed and not yet sent, or sent and not yet answered. */
  sending: number;
  /** Saves that did not reach the server and are tried again on their own. */
  waiting: number;
  /** Unsaved words this device could not keep a copy of. */
  unkept: number;
  /** Words the server will not take as they are. */
  refused: Place[];
  /** Words set aside on this device because the saved copy changed somewhere else. */
  aside: Place[];
};

export type SaveSnapshot =
  | { state: "idle" | "saved" | "waiting" | "unkept" }
  /** `landed`: whether anything was saved before this, so "Saved" can stay up through a quick save. */
  | { state: "saving"; landed: boolean }
  | { state: "refused" | "aside"; href?: string };

type Source = () => SaveCounts;

const sources = new Set<Source>();
const retries = new Set<() => void>();
const listeners = new Set<() => void>();
const idle: SaveSnapshot = { state: "idle" };
let snapshot: SaveSnapshot = idle;
// Whether anything has been saved since the app opened: "Saved" is said only after a save.
let landed = false;
let asking = false;

function askFirst(event: BeforeUnloadEvent) {
  event.preventDefault();
}

function read(): SaveSnapshot {
  const total: SaveCounts = { sending: 0, waiting: 0, unkept: 0, refused: [], aside: [] };
  for (const source of sources) {
    const counts = source();
    total.sending += counts.sending;
    total.waiting += counts.waiting;
    total.unkept += counts.unkept;
    total.refused.push(...counts.refused);
    total.aside.push(...counts.aside);
  }
  // Words that could be lost come first, then what needs the writer, then what is only on its way.
  if (total.unkept) return { state: "unkept" };
  if (total.waiting) return { state: "waiting" };
  if (total.refused.length) return { state: "refused", href: total.refused[0].href };
  if (total.aside.length) return { state: "aside", href: total.aside[0].href };
  if (total.sending) return { state: "saving", landed };
  return landed ? { state: "saved" } : idle;
}

/** Adds one way of saving to what the app says, and how to try its waiting saves now. */
export function addSaveSource(source: Source, retryNow?: () => void) {
  sources.add(source);
  if (retryNow) retries.add(retryNow);
}

/** Tries now every save that is waiting to be tried again. */
export function retrySaves() {
  for (const retry of retries) retry();
}

/** Called by a source when its counts changed, or a save landed. */
export function saveChanged(saved = false) {
  if (saved) landed = true;
  const next = read();
  // Leaving asks first only while words would be lost: unsaved and not kept on this device.
  const ask = next.state === "unkept";
  if (ask !== asking && typeof window !== "undefined") {
    asking = ask;
    if (ask) window.addEventListener("beforeunload", askFirst);
    else window.removeEventListener("beforeunload", askFirst);
  }
  if (JSON.stringify(next) === JSON.stringify(snapshot)) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

export function saveSnapshot(): SaveSnapshot {
  return snapshot;
}

export function idleSnapshot(): SaveSnapshot {
  return idle;
}

export function onSaveChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
