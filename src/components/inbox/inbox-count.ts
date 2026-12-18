import { useLayoutEffect, useSyncExternalStore } from "react";

// How many captures wait in the inbox, as the open inbox counts them. The
// sidebar shows this while the inbox is open, so its count moves with the
// pile at once rather than when the server next answers.

let count: number | null = null;
const listeners = new Set<() => void>();

/** The open inbox's count, or null when no inbox is open to count. */
export function inboxCount(): number | null {
  return count;
}

export function showInboxCount(next: number | null) {
  if (next === count) return;
  count = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The server's count, as the sidebar was last given it, for the capture to add
// what it catches away from the inbox to.
let served: number | undefined;
const servedListeners = new Set<() => void>();

/** The server's count of the inbox, as the sidebar is given it. */
export function serveInboxCount(next: number) {
  if (next === served) return;
  served = next;
  for (const listener of servedListeners) listener();
}

/** The open inbox's count, or `fallback`, the server's, when none is open. */
export function useInboxCount(fallback: number): number {
  useLayoutEffect(() => serveInboxCount(fallback), [fallback]);
  return useSyncExternalStore(subscribe, inboxCount, () => null) ?? fallback;
}

/** The server's count of the inbox, once the sidebar has it. */
export function useServedInboxCount(): number | undefined {
  return useSyncExternalStore(
    (listener) => {
      servedListeners.add(listener);
      return () => servedListeners.delete(listener);
    },
    () => served,
    () => undefined,
  );
}
