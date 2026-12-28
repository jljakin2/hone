"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { CheckIcon } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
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
 * sits in the page's bar (components/shell/page.tsx), before the page's
 * own controls at the bar's right end, which it never moves.
 *
 * `compact` is for a bar with no room for a sentence, an essay's or a list's: all is well
 * (saved, saving) is a mark with its words in a tooltip, and in words only on
 * a wide screen; anything the writer has to read is a row of its own at the
 * foot of the bar, which grows by it, so nothing in the bar moves and nothing
 * on the page is covered. What it says, and when, is the same either way.
 */
export function SaveStatus({ compact = false }: { compact?: boolean }) {
  // A page the router keeps for Back stays in the document, hidden, with its bar: only the bar on screen says it.
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    // The effect running is the only sign that this bar is the one on screen: React stops a hidden page's effects.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnScreen(true);
    return () => setOnScreen(false);
  }, []);
  return onScreen ? <Status compact={compact} /> : null;
}

function Status({ compact: asked }: { compact: boolean }) {
  // A phone's bar is short of room on every page: the mark, and a row of the bar for what has to be read.
  const compact = useIsMobile() || asked;
  const save = useSyncExternalStore(onSaveChange, saveSnapshot, idleSnapshot);
  const online = useSyncExternalStore(
    onConnection,
    () => navigator.onLine,
    () => true,
  );
  // The bar's row for what has to be read (components/shell/page.tsx), found from where this sits in the bar.
  const [line, setLine] = useState<Element | null>(null);
  const place = useCallback(
    (here: HTMLElement | null) => setLine(here?.closest("[data-page-bar]")?.querySelector("[data-save-line]") ?? null),
    [],
  );
  // What stands under the bar (a panel, a list's pinned heading) starts under that row too.
  useEffect(() => {
    if (!line || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const watch = new ResizeObserver(() => {
      root.style.setProperty("--bar-line", `${line.getBoundingClientRect().height}px`);
      // The row never takes the caret: a field being typed in is scrolled clear of the grown bar.
      const caret = document.getSelection();
      const bar = line.closest("[data-page-bar]");
      if (!bar || !caret?.rangeCount || !(document.activeElement instanceof HTMLElement)) return;
      if (!document.activeElement.matches("textarea, input, [contenteditable]")) return;
      const range = caret.getRangeAt(0);
      const at = (range.getClientRects()[0] ?? document.activeElement.getBoundingClientRect()).top;
      const under = bar.getBoundingClientRect().bottom - at;
      if (under > 0) window.scrollBy(0, -under);
    });
    watch.observe(line);
    return () => {
      watch.disconnect();
      root.style.removeProperty("--bar-line");
    };
  }, [line]);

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

  // All is well, or on its way to it: nothing the writer has to read.
  const quiet = online && (save.state === "saved" || save.state === "saving" || save.state === "draft");
  const size = compact ? "line" : "xs";
  const actions = (
    <>
      {online && save.state === "waiting" && (
        <Button size={size} variant="outline" onClick={retrySaves}>
          Retry now
        </Button>
      )}
      {online && href && (save.state === "refused" || save.state === "aside") && (
        <Link href={href} className={buttonVariants({ size, variant: "outline" })}>
          {save.state === "aside" ? "See both" : "See why"}
        </Link>
      )}
    </>
  );

  if (compact) {
    return (
      <div ref={place} data-slot="save-status" data-state={save.state} className="flex shrink-0 items-center has-[p:empty]:hidden">
        {quiet && (
          <Tooltip>
            <TooltipTrigger
              render={<span role="img" aria-label={words} className="flex size-5 items-center justify-center text-muted-foreground 2xl:hidden" />}
            >
              {save.state === "saved" ? (
                <CheckIcon aria-hidden="true" className="size-3.5" strokeWidth={1.5} />
              ) : (
                <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-pulse" />
              )}
            </TooltipTrigger>
            <TooltipContent>{words}</TooltipContent>
          </Tooltip>
        )}
        {/* Always here, so a screen reader hears each change. */}
        <p
          role="status"
          className={cn("px-step-2 text-caption text-muted-foreground empty:hidden", quiet ? "max-2xl:sr-only" : "sr-only")}
        >
          {words}
        </p>
        {/* What has to be read: a row of the bar's own, under its controls, so the page starts below it. */}
        {!quiet &&
          words &&
          line &&
          createPortal(
            <div data-line="" className="flex min-h-7 items-center justify-center gap-step-2 border-t px-step-4 py-step-1">
              <span aria-hidden="true" className={cn("text-caption text-pretty", urgent ? "text-destructive" : "text-muted-foreground")}>
                {words}
              </span>
              {actions}
            </div>,
            line,
          )}
      </div>
    );
  }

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
      {actions}
    </div>
  );
}
