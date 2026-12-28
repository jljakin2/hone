"use client";

import { useMemo, useSyncExternalStore } from "react";

import { columnsCookie, hiddenFrom, hiddenValue } from "@/lib/list-columns";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function read(name: string): string {
  const start = `${name}=`;
  return document.cookie.split("; ").find((one) => one.startsWith(start))?.slice(start.length) ?? "";
}

/** The columns the writer has hidden in a list. `sent` is what the server read, for the first paint. */
export function useHiddenColumns(list: string, sent: string[] = []): string[] {
  const value = useSyncExternalStore(subscribe, () => read(columnsCookie(list)), () => hiddenValue(sent));
  return useMemo(() => hiddenFrom(value), [value]);
}

/** Hides these columns of a list and shows its others, from now on. */
export function hideColumns(list: string, hidden: string[]) {
  // A year, so the choice outlasts the session.
  document.cookie = `${columnsCookie(list)}=${hiddenValue(hidden)}; path=/; max-age=31536000; samesite=lax`;
  for (const listener of listeners) listener();
}
