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

/**
 * The one place the app says whether the writer's words are saved. "Saved"
 * only while the server has every word on the page; plain when it does not,
 * and what happens to the words meanwhile. It
 * sits in the page's bar (components/shell/page.tsx), before the place the
 * page's own controls take at the bar's right end.
 */
export function SaveStatus() {
  // A page the router keeps for Back stays in the document, hidden, with its bar: only the bar on screen says it.
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    // The effect running is the only sign that this bar is the one on screen: React stops a hidden page's effects.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnScreen(true);
    return () => setOnScreen(false);
  }, []);
  return onScreen ? <Status /> : null;
}

function Status() {
  const save = useSyncExternalStore(onSaveChange, saveSnapshot, idleSnapshot);
  const online = useSyncExternalStore(
    onConnection,
    () => navigator.onLine,
    () => true,
  );
  // A link pressed while offline: the page cannot open, and the browser's own error page would take the app away.
  const [stopped, setStopped] = useState(false);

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
      : save.unsent || save.state === "draft"
        ? "Offline. Your words are kept on this device."
        : "Offline.";
  } else if (save.state === "waiting") words = "Not saved yet. Will retry.";
  else if (save.state === "refused") words = "Some words can’t be saved.";
  else if (save.state === "aside") words = "Changed in two places. Both are kept.";
  // From the first key until the server has exactly what is on the page, never "Saved".
  else if (save.state === "saving") words = "Saving…";
  else if (save.state === "draft") words = "Not sent yet. Kept on this device.";
  else if (save.state === "saved") words = "Saved";

  const href = "href" in save ? save.href : undefined;

  return (
    <div
      data-slot="save-status"
      data-state={save.state}
      className="flex max-w-[min(22rem,60vw)] shrink-0 items-center gap-step-1 has-[p:empty]:hidden"
    >
      {/* Always here, so a screen reader hears each change. */}
      <p
        role="status"
        className={cn(
          "px-step-2 text-caption text-pretty empty:hidden",
          urgent ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {words}
      </p>
      {online && save.state === "waiting" && (
        <Button size="xs" variant="outline" onClick={retrySaves}>
          Retry now
        </Button>
      )}
      {online && href && (save.state === "refused" || save.state === "aside") && (
        <Link href={href} className={buttonVariants({ size: "xs", variant: "outline" })}>
          {save.state === "aside" ? "See both" : "See why"}
        </Link>
      )}
    </div>
  );
}
