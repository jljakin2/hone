// What the app says about saving, in one place (components/saving/save-status.tsx).
// Every way the app saves reports here: the kept stores (lib/kept-store.ts),
// which hold the writer's words on the device until the server has them, and
// the plain actions (components/pieces/attempt.ts), such as placing a card,
// and the fields whose words are not sent yet (lib/use-draft.ts).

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
  /** Fields on the page holding words the writer has not sent yet, such as a try not added. */
  drafts: number;
};

/** `unsent`: how many things the server does not have yet, for what signing out asks. */
export type SaveSnapshot = { unsent: number } & (
  | { state: "idle" | "saved" | "saving" | "draft" | "waiting" | "unkept" }
  | { state: "refused" | "aside"; href?: string }
);

type Source = () => SaveCounts;

const sources = new Set<Source>();
const retries = new Set<() => void>();
const listeners = new Set<() => void>();
const idle: SaveSnapshot = { state: "idle", unsent: 0 };
let snapshot: SaveSnapshot = idle;
// Whether anything has been saved since the app opened: "Saved" is said only after a save.
let landed = false;
let asking = false;

function askFirst(event: BeforeUnloadEvent) {
  event.preventDefault();
}

function read(): SaveSnapshot {
  const total: SaveCounts = { sending: 0, waiting: 0, unkept: 0, refused: [], aside: [], drafts: 0 };
  for (const source of sources) {
    const counts = source();
    total.sending += counts.sending;
    total.waiting += counts.waiting;
    total.unkept += counts.unkept;
    total.refused.push(...counts.refused);
    total.aside.push(...counts.aside);
    total.drafts += counts.drafts;
  }
  const unsent = total.sending + total.waiting + total.refused.length + total.drafts;
  // Words that could be lost come first, then what needs the writer, then what is only on its way.
  // "Saved" is said only while the server has every word on the page.
  if (total.unkept) return { state: "unkept", unsent: Math.max(unsent, total.unkept) };
  if (total.waiting) return { state: "waiting", unsent };
  if (total.refused.length) return { state: "refused", href: total.refused[0].href, unsent };
  if (total.aside.length) return { state: "aside", href: total.aside[0].href, unsent };
  if (total.sending) return { state: "saving", unsent };
  if (total.drafts) return { state: "draft", unsent };
  return landed ? { state: "saved", unsent } : idle;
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
