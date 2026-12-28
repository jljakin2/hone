"use client";

import { useMemo, useSyncExternalStore } from "react";

import { cardsValue, columnsCookie, hiddenFrom, hiddenValue, viewCookie } from "@/lib/list-columns";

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

function keep(name: string, value: string) {
  // A year, so the choice outlasts the session.
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
  for (const listener of listeners) listener();
}

/** Hides these columns of a list and shows its others, from now on. */
export const hideColumns = (list: string, hidden: string[]) => keep(columnsCookie(list), hiddenValue(hidden));

/** Whether the writer sees a list as cards. `sent` is what the server read, for the first paint. */
export function useCards(list: string | undefined, sent = false): boolean {
  return useSyncExternalStore(subscribe, () => list !== undefined && read(viewCookie(list)) === cardsValue, () => sent);
}

/** Shows a list as cards or as a table, from now on. */
export const showAsCards = (list: string, cards: boolean) => keep(viewCookie(list), cards ? cardsValue : "table");
