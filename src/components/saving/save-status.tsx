"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { idleSnapshot, onSaveChange, retrySaves, saveSnapshot } from "@/lib/save-state";
import { cn } from "@/lib/utils";

function onConnection(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

// A save shorter than this is not worth a word.
const slowAfter = 1000;

/**
 * The one place the app says whether the writer's words are saved. Quiet when
 * they are; plain when they are not, and what happens to them meanwhile. It
 * sits at the right end of the top bar on every page.
 */
export function SaveStatus() {
  const save = useSyncExternalStore(onSaveChange, saveSnapshot, idleSnapshot);
  const online = useSyncExternalStore(
    onConnection,
    () => navigator.onLine,
    () => true,
  );
  const [slow, setSlow] = useState(false);
  // A link pressed while offline: the page cannot open, and the browser's own error page would take the app away.
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    if (save.state !== "saving") return;
    const timer = setTimeout(() => setSlow(true), slowAfter);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [save.state]);

  useEffect(() => {
    if (online) return;
    const stop = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== location.origin || link.target === "_blank") return;
      if (link.pathname === location.pathname && link.hash) return;
      event.preventDefault();
      event.stopPropagation();
      setStopped(true);
    };
    document.addEventListener("click", stop, true);
    return () => {
      document.removeEventListener("click", stop, true);
      setStopped(false);
    };
  }, [online]);

  let words = "";
  let urgent = false;
  if (save.state === "unkept") {
    words = "Not saved yet, and this device can’t keep a copy. Stay on this page.";
    urgent = true;
  } else if (!online) {
    words = stopped
      ? "Offline. That page can’t open until you’re back online."
      : save.state === "waiting" || save.state === "saving"
        ? "Offline. Your words are kept on this device."
        : "Offline.";
  } else if (save.state === "waiting") words = "Not saved yet. Will retry.";
  else if (save.state === "refused") words = "Some words can’t be saved.";
  else if (save.state === "aside") words = "Changed in two places. Both are kept.";
  else if (save.state === "saving") words = slow ? "Saving…" : save.landed ? "Saved" : "";
  else if (save.state === "saved") words = "Saved";

  const href = "href" in save ? save.href : undefined;

  return (
    <div
      data-slot="save-status"
      data-state={save.state}
      className="pointer-events-none fixed end-3 top-0 z-20 flex h-12 max-w-[calc(100vw-9rem)] items-center gap-1 max-md:end-20"
    >
      {/* Always here, so a screen reader hears each change. */}
      <p
        role="status"
        className={cn(
          "pointer-events-auto rounded-md bg-background px-2 py-1 text-xs text-pretty empty:hidden",
          urgent ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {words}
      </p>
      {online && save.state === "waiting" && (
        <Button size="xs" variant="outline" className="pointer-events-auto" onClick={retrySaves}>
          Retry now
        </Button>
      )}
      {online && href && (save.state === "refused" || save.state === "aside") && (
        <Link href={href} className={cn(buttonVariants({ size: "xs", variant: "outline" }), "pointer-events-auto")}>
          {save.state === "aside" ? "See both" : "See why"}
        </Link>
      )}
    </div>
  );
}
