"use client";

import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";

/** What the bar says about the last thing done to the list, with the way to take it back. */
export type Status = {
  message: React.ReactNode;
  undo?: () => void;
  /** The plain key that presses Undo on this page, shown on it. */
  keys?: string;
  tone?: "quiet" | "error";
};

// A store outside React, as the sidebar's place is: the list that speaks sits
// in the page's body, and the bar that shows it is beside it, not above it.
let current: Status | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Says something in the bar, or with null takes it away. Given a function, it
 * says what that makes of what the bar says now: so a list can take its own
 * line away without taking another's.
 */
export function showStatus(status: Status | null | ((said: Status | null) => Status | null)) {
  const next = typeof status === "function" ? status(current) : status;
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

/** Whether this is what the bar says now. */
export const isSaid = (status: Status | null) => status !== null && status === current;

/** What the bar would say now, for a page that says it somewhere else: an essay's bar has no room for it. */
export function useStatus() {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** Round a bar's title that a phone has no room for beside what the bar says: it is back once that is gone. */
export function GivesWay({ children }: { children: React.ReactNode }) {
  const said = useStatus() !== null;
  return (
    <span data-gone={said || undefined} className="contents">
      {children}
    </span>
  );
}

/** Puts the cursor on the bar's Undo, if one is offered. False when none is. */
export function focusUndo() {
  const undo = document.querySelector<HTMLElement>("[data-page-bar] [data-undo]");
  if (!undo?.offsetParent) return false;
  undo.focus();
  return true;
}

/**
 * The bar's free middle. Empty, it is the space between the page's views and
 * its controls. After a delete it holds one line and Undo, where the writer
 * can reach it however far the list has scrolled, and nothing on the page
 * moves to make room for it. The cursor stays in the list; Tab from a row, or
 * Mod-Z, reaches the Undo.
 */
export function BarStatus() {
  const status = useSyncExternalStore(subscribe, () => current, () => null);

  return (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-step-1 md:justify-center">
      {status && (
        <p
          role={status.tone === "error" ? "alert" : "status"}
          className={
            status.tone === "error"
              ? "flex min-w-0 items-center gap-step-1 truncate text-ui text-destructive"
              : "flex min-w-0 items-center gap-step-1 truncate text-ui text-muted-foreground"
          }
        >
          {/* A phone's bar is short, and high enough for two lines. */}
          <span className="truncate max-md:line-clamp-2 max-md:leading-tight max-md:whitespace-normal">{status.message}</span>
          {status.undo && (
            <Button data-undo="" type="button" variant="link" size="bar" className="shrink-0" aria-keyshortcuts={`${status.keys ? `${status.keys} ` : ""}Control+Z Meta+Z`} onClick={status.undo}>
              Undo
              {status.keys && <Kbd aria-hidden="true">{status.keys}</Kbd>}
            </Button>
          )}
        </p>
      )}
    </div>
  );
}
