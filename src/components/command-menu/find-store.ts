"use client";

import { useSyncExternalStore } from "react";

import { type Found, type Indexed, indexed } from "@/lib/search/find";

// Everything the menu can find, read from /find-index and kept for as long as
// the app is open. It is read when the app opens and again each time the menu
// does; a key typed in the menu reads nothing.
type State = { index: Indexed[] | null; failed: boolean };

let state: State = { index: null, failed: false };
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

/** Reads the index again. What is already here stays until the new one has come, and if it does not come. */
export function readFindIndex() {
  reading ??= fetch("/find-index")
    .then((response) => (response.ok ? (response.json() as Promise<Found[]>) : Promise.reject(new Error(String(response.status)))))
    .then(
      (found) => set({ index: indexed(found), failed: false }),
      () => set({ index: state.index, failed: state.index === null }),
    )
    .finally(() => {
      reading = null;
    });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const none: State = { index: null, failed: false };

export const useFindIndex = () => useSyncExternalStore(subscribe, () => state, () => none);

// What the writer opened last on this device, newest first, by the key the
// index knows each thing by. Kept in the browser: it is a convenience, and
// another device starts its own.
const recentKey = "hone:recent";
const recentKept = 8;

const keyOf = (pathname: string) => {
  const [, place, id] = pathname.split("/");
  const kind = { notes: "note", pieces: "piece", tags: "tag" }[place];
  return kind && id && id !== "new" ? `${kind}-${id}` : null;
};

export function recentKeys(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    return Array.isArray(kept) ? kept.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

/** Notes that the page at this address was opened, if it is a note, an essay or a tag. */
export function noteVisit(pathname: string) {
  const key = keyOf(pathname);
  if (!key) return;
  try {
    localStorage.setItem(recentKey, JSON.stringify([key, ...recentKeys().filter((one) => one !== key)].slice(0, recentKept)));
  } catch {
    // A browser that keeps nothing still finds everything; it only forgets what was open.
  }
}
