"use client";

import { useSyncExternalStore } from "react";

import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const key = "hone:suggest-as-i-go";
const listeners = new Set<() => void>();

// Kept here too, for a browser that keeps nothing.
let on: boolean | undefined;

function read(): boolean {
  if (on !== undefined) return on;
  try {
    on = window.localStorage.getItem(key) === "on";
  } catch {
    on = false;
  }
  return on;
}

function set(next: boolean) {
  on = next;
  try {
    if (next) window.localStorage.setItem(key, "on");
    else window.localStorage.removeItem(key);
  } catch {
    // Private browsing: it lasts as long as the page.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the writer wants each unlinked note's suggestions asked for as it opens. Off until they say so. */
export const useSuggestAsIGo = () => useSyncExternalStore(subscribe, read, () => false);

/** The switch for it: going through several notes, the writer asks once and not on each. */
export function SuggestAsIGo({ className }: { className?: string }) {
  return (
    <label className={cn("flex shrink-0 items-center gap-step-2 text-ui text-muted-foreground", className)}>
      Suggest as I go
      <Switch size="sm" checked={useSuggestAsIGo()} onCheckedChange={set} />
    </label>
  );
}
