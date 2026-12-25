"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";

/** What the bar says about the last thing done to the list, with the way to take it back. */
export type Status = { message: string; undo?: () => void; tone?: "quiet" | "error" };

// A store outside React, as the sidebar's place is: the list that speaks sits
// in the page's body, and the bar that shows it is beside it, not above it.
let current: Status | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Says something in the bar, or with null takes it away. */
export function showStatus(status: Status | null) {
  current = status;
  for (const listener of listeners) listener();
}

/**
 * The bar's free middle. Empty, it is the space between the page's views and
 * its controls. After a delete it holds one line and Undo, where the writer
 * can reach it however far the list has scrolled, and nothing on the page
 * moves to make room for it.
 */
export function BarStatus() {
  const status = useSyncExternalStore(subscribe, () => current, () => null);
  const undo = useRef<HTMLButtonElement>(null);
  const message = status?.message;
  // Undo takes the cursor, as it did on the list before, so one key takes the delete back.
  useEffect(() => {
    if (message) undo.current?.focus({ preventScroll: true });
  }, [message]);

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
          <span className="truncate">{status.message}</span>
          {status.undo && (
            <Button ref={undo} type="button" variant="link" size="bar" onClick={status.undo}>
              Undo
            </Button>
          )}
        </p>
      )}
    </div>
  );
}
