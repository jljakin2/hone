import { useSyncExternalStore } from "react";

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

/** The open inbox's count, or `fallback`, the server's, when none is open. */
export function useInboxCount(fallback: number): number {
  return useSyncExternalStore(subscribe, inboxCount, () => null) ?? fallback;
}
