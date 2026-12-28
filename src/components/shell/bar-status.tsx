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
// A delete's Undo has a place of its own, so nothing else said or taken away
// in the bar can take it: without it the notes would be gone for good.
let offered: Status | null = null;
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

/** Offers a delete's Undo in the bar, or with null takes it away. It stays beside whatever else the bar says, until its own list takes it away. */
export function offerStatus(status: Status | null) {
  if (status === offered && !(status && current)) return;
  offered = status;
  // The newest thing done is what the bar is about.
  if (status) current = null;
  for (const listener of listeners) listener();
}

const newest = () => current ?? offered;

/** Whether this is the last thing the bar said. */
export const isSaid = (status: Status | null) => status !== null && status === newest();

/** What the bar would say now, for a page that says it somewhere else: an essay's bar has no room for it. */
export function useStatus() {
  return useSyncExternalStore(subscribe, newest, () => null);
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
  const said = useSyncExternalStore(subscribe, () => current, () => null);
  const offer = useSyncExternalStore(subscribe, () => offered, () => null);

  return (
    <div className="flex min-w-0 flex-1 items-center justify-end gap-step-2 md:justify-center">
      {said && <Line status={said} />}
      {/* The plain key presses the last thing done, so it is shown on that one only. */}
      {offer && <Line status={said ? { ...offer, keys: undefined } : offer} />}
    </div>
  );
}

function Line({ status }: { status: Status }) {
  return (
    <p
      data-said=""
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
  );
}
