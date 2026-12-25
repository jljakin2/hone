"use client";

import { useEffect, useState } from "react";

import { LoadFailed } from "./load-failed";

/** A page still on its placeholder after this long is said to be slow, with a way to retry. */
export const slowAfter = 7000;

// Every placeholder the app draws while a page loads: the skeletons, a note's frame, and the graph's empty board.
const placeholders = '[data-slot="skeleton"], [data-note-frame], [aria-busy="true"]:not(tr)';

/**
 * Watches for a page that never arrives. The server gives up its own reads
 * and says so in the page's place (lib/supabase/timed-fetch.ts); this covers
 * what that cannot, such as the connection to Hone itself stalling: whatever
 * the cause, a placeholder never stays on screen unexplained.
 */
export function LoadWatch() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let since: number | null = null;
    const timer = setInterval(() => {
      const waiting = document.querySelector(placeholders) !== null;
      if (!waiting) since = null;
      else since ??= Date.now();
      setSlow(since !== null && Date.now() - since >= slowAfter);
    }, 250);
    return () => clearInterval(timer);
  }, []);

  if (!slow) return null;
  return (
    <div className="fixed inset-x-4 top-16 z-30 mx-auto w-fit rounded-lg bg-background shadow-md">
      <LoadFailed slow retry={() => window.location.reload()} />
    </div>
  );
}
