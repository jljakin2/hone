"use client";

import { useLayoutEffect, useMemo, useSyncExternalStore } from "react";

import { type GraphColours, paintColours, parseColours } from "@/lib/graph/colours";

const keyOf = (user: string) => `hone:graph-colours:${user}`;
const listeners = new Set<() => void>();
// Kept here too, for a browser that keeps nothing.
const kept = new Map<string, string | null>();

function subscribe(listener: () => void) {
  // Changed in another tab.
  const other = (event: StorageEvent) => {
    if (event.key?.startsWith(keyOf(""))) {
      kept.clear();
      listener();
    }
  };
  listeners.add(listener);
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", other);
  };
}

function read(user: string): string | null {
  if (!kept.has(user)) {
    try {
      kept.set(user, window.localStorage.getItem(keyOf(user)));
    } catch {
      kept.set(user, null);
    }
  }
  return kept.get(user)!;
}

/** The colours this writer has picked for the graph; none where it has Hone's own. */
export function useGraphColours(user: string): GraphColours {
  const raw = useSyncExternalStore(subscribe, () => read(user), () => null);
  return useMemo(() => parseColours(raw), [raw]);
}

export function setGraphColours(user: string, colours: GraphColours) {
  const raw = Object.values(colours).some(Boolean) ? JSON.stringify(colours) : null;
  kept.set(user, raw);
  try {
    if (raw) window.localStorage.setItem(keyOf(user), raw);
    else window.localStorage.removeItem(keyOf(user));
  } catch {
    // Private browsing: it lasts as long as the page.
  }
  for (const listener of listeners) listener();
}

/** Paints every page's graph with the signed-in writer's colours. */
export function PaintGraphColours({ user }: { user: string }) {
  const colours = useGraphColours(user);
  useLayoutEffect(() => {
    paintColours(colours);
    return () => paintColours({});
  }, [colours]);
  return null;
}
