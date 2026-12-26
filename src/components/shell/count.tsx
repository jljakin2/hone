"use client";

import { useSyncExternalStore } from "react";

// Rows deleted on this screen and not yet gone from what the server sent: the
// counts in the bar go down at once, before the list is read again.
let gone = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Says how many of the rows the server sent have been deleted here since. */
export function setGone(count: number) {
  if (gone === count) return;
  gone = count;
  for (const listener of listeners) listener();
}

const useGone = () => useSyncExternalStore(subscribe, () => gone, () => 0);

/** How many a list holds in all, beside its title. It does not change as the list is narrowed, so nothing after it moves. */
export function Count({ all }: { all: number }) {
  return Math.max(0, all - useGone()).toLocaleString("en-GB");
}

/** How many of them a search or a filter leaves: "36 of 562". */
export function Found({ shown, all }: { shown: number; all: number }) {
  const less = useGone();
  return `${Math.max(0, shown - less).toLocaleString("en-GB")} of ${Math.max(0, all - less).toLocaleString("en-GB")}`;
}
