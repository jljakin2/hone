"use client";

import { useEffect, useSyncExternalStore } from "react";

/** Where the writer is: one of the places in the sidebar, or the workspace menu. */
export type Place = "home" | "inbox" | "notecards" | "sources" | "essays" | "tags" | "graph" | "not-linked" | "health" | "workspace";

// The place a page names for itself, for pages whose address does not say.
// A store outside React rather than context: an update to context above a page
// still streaming in would make React throw the page's server HTML away and
// draw it again. Only the sidebar, beside the page, listens here.
let marked: Place | null = null;
const listeners = new Set<() => void>();

function mark(place: Place | null) {
  marked = place;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Rendered by a page to say which place it belongs to, such as a note in the inbox. */
export function MarkPlace({ place }: { place: Place }) {
  useEffect(() => {
    mark(place);
    return () => mark(null);
  }, [place]);
  return null;
}

/** The place for this address, unless the page has named its own. */
export function placeOf(pathname: string, named: Place | null): Place | null {
  if (named) return named;
  if (pathname === "/") return "home";
  if (pathname === "/inbox") return "inbox";
  if (pathname === "/notecards") return "notecards";
  if (pathname === "/tags" || pathname.startsWith("/tags/")) return "tags";
  if (pathname === "/sources") return "sources";
  if (pathname === "/essays" || pathname.startsWith("/pieces/")) return "essays";
  if (pathname === "/graph") return "graph";
  if (pathname === "/not-linked" || pathname === "/not-linked/left") return "not-linked";
  if (pathname === "/health" || pathname.startsWith("/health/")) return "health";
  if (pathname === "/settings" || pathname === "/import" || pathname === "/export") return "workspace";
  return null;
}

export function useCurrentPlace(pathname: string): Place | null {
  const named = useSyncExternalStore(subscribe, () => marked, () => null);
  return placeOf(pathname, named);
}
