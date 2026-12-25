import { unstable_rethrow } from "next/navigation";

import { saveRetrying } from "@/lib/save-before-leaving";
import { addSaveSource, saveChanged } from "@/lib/save-state";

const failed = "That didn't save. Try again.";

// How many things are not saved yet. While any is, leaving the page asks first.
let unsaved = 0;

// What the app says about saving (lib/save-state.ts) counts these actions too:
// the ones on their way, and the ones being sent again.
let sending = 0;
let waiting = 0;
addSaveSource(() => ({ sending: sending - waiting, waiting, unkept: 0, refused: [], aside: [], drafts: 0 }));

function askFirst(event: BeforeUnloadEvent) {
  event.preventDefault();
}

/** Makes leaving the page ask first, until the returned function is called. */
export function holdLeaving(): () => void {
  if (unsaved++ === 0) window.addEventListener("beforeunload", askFirst);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--unsaved === 0) window.removeEventListener("beforeunload", askFirst);
  };
}

/**
 * Runs a server action, reading a failed request as an error like any other.
 * Until it is done, closing or reloading the page asks the writer first.
 */
export async function attempt<T extends { error?: string }>(action: () => Promise<T>): Promise<T | { error: string }> {
  const release = holdLeaving();
  try {
    return await action();
  } catch {
    return { error: failed };
  } finally {
    release();
  }
}

// How long a save waits before it is tried again, doubling each time up to the most.
export const retryAfter = { first: 2000, most: 30_000 };

/**
 * Runs a server action until it reaches the server, as the inbox does: a
 * request that fails on the way (offline, a dropped connection: the browser's
 * fetch throws a TypeError) is sent again on its own after 2 s, doubling to
 * 30 s, and `onRetrying` says so meanwhile. Whatever the server answers is
 * final and returned, an error or a throw included: sending it again would get
 * the same answer. Until it is done, closing or reloading the page asks the
 * writer first.
 */
export async function persist<T extends { error?: string }>(
  action: () => Promise<T>,
  onRetrying?: (retrying: boolean) => void,
): Promise<T | { error: string }> {
  const release = holdLeaving();
  let stopRetrying: (() => void) | null = null;
  let landed = false;
  sending++;
  saveChanged();
  try {
    for (let wait = retryAfter.first; ; wait = Math.min(wait * 2, retryAfter.most)) {
      try {
        const result = await action();
        onRetrying?.(false);
        landed = !result.error;
        return result;
      } catch (error) {
        // A redirect the server answered with is Next.js's to follow.
        unstable_rethrow(error);
        if (!(error instanceof TypeError)) {
          onRetrying?.(false);
          return { error: failed };
        }
        onRetrying?.(true);
        if (!stopRetrying) {
          stopRetrying = saveRetrying();
          waiting++;
          saveChanged();
        }
        // The connection coming back tries again at once.
        await new Promise<void>((resolve) => {
          const again = () => {
            clearTimeout(timer);
            window.removeEventListener("online", again);
            resolve();
          };
          const timer = setTimeout(again, wait);
          window.addEventListener("online", again);
        });
      }
    }
  } finally {
    if (stopRetrying) waiting--;
    sending--;
    stopRetrying?.();
    release();
    saveChanged(landed);
  }
}

/**
 * Runs jobs one at a time, in the order made. `retrying(true)` from inside a
 * job says a save is being sent again; that holds until every job queued has
 * finished, so one save landing never reads as saved while others wait.
 */
export function inOrder(onRetrying?: (retrying: boolean) => void) {
  let last: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  const later = <T>(job: () => Promise<T>) => {
    waiting++;
    const run = last.then(job).finally(() => {
      if (--waiting === 0) onRetrying?.(false);
    });
    last = run.catch(() => {});
    return run;
  };
  const retrying = (now: boolean) => {
    if (now) onRetrying?.(true);
  };
  return { later, retrying };
}

/**
 * Runs saves one at a time, in the order made, each through `persist`: a save
 * that is being sent again holds the ones after it, so an older save never
 * lands over a newer one, and nothing runs ahead of the save it depends on.
 */
export function saveInOrder(onRetrying?: (retrying: boolean) => void) {
  const { later, retrying } = inOrder(onRetrying);
  return <T extends { error?: string }>(action: () => Promise<T>) => later(() => persist(action, retrying));
}
