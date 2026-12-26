"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { useStatus } from "@/components/shell/bar-status";
import { offerUndo, useUndoKey } from "@/components/tags/undo";
import { toast, Toaster, ToastStack, useToasts } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/**
 * Where an essay's steps say what was just done and offer to take it back:
 * an idea removed, a sentence taken out, a change that did not save. The
 * essay's bar holds the four steps and has no room for a sentence, so each
 * is a toast at the foot of the screen, and stays through the steps. Each
 * offer is a toast of its own, one above the other, so none takes another's
 * Undo away. On the board they stand clear of the tools there, and of a
 * picked card's actions on a phone; on Write the page moves up so the line
 * being written is never under one.
 */
export function EssayToasts() {
  useUndoKey();
  const status = useStatus();
  useEffect(() => {
    if (!status) return;
    const { message, undo, tone } = status;
    const id = undo
      ? offerUndo({ title: message, undo })
      : toast.add({ title: message, timeout: tone === "error" ? 8000 : 3000, priority: tone === "error" ? "high" : "low" });
    return () => toast.close(id);
  }, [status]);
  const path = usePathname();
  const board = path.endsWith("/arrange");

  return (
    <Toaster>
      {path.endsWith("/write") && <CaretClear />}
      <ToastStack apart className={cn("self-center", board && "bottom-[calc(9rem+var(--foot-room))] md:bottom-20")} />
    </Toaster>
  );
}

// The room left between the line being written and the toasts above the foot of the screen.
const clear = 8;

/**
 * On Write a toast comes up while the writer is in a paragraph: the page
 * scrolls just enough that the caret, and the row of tools under its
 * paragraph where that fits, are above the toasts.
 */
function CaretClear() {
  const count = useToasts().length;
  useEffect(() => {
    if (!count) return;
    // Once the new toast has taken its place.
    const timer = setTimeout(() => {
      const field = document.activeElement;
      const range = document.getSelection()?.rangeCount ? document.getSelection()?.getRangeAt(0) : null;
      if (!(field instanceof HTMLElement) || !field.matches("[contenteditable], textarea") || !range) return;
      const toasts = [...document.querySelectorAll("[data-slot=toast]:not([data-limited]), [data-slot=toast-more]")]
        .map((one) => one.getBoundingClientRect())
        .filter((box) => box.height > 0);
      if (!toasts.length) return;
      const limit = Math.min(...toasts.map((box) => box.top)) - clear;
      const caret = range.getClientRects()[0] ?? field.getBoundingClientRect();
      const foot = field.closest(":has([data-paragraph-foot])")?.querySelector("[data-paragraph-foot]")?.getBoundingClientRect();
      // Pages kept for Back are in the document with their bars, not drawn: the bar on screen is the one with a height.
      const bar = Math.max(0, ...[...document.querySelectorAll("[data-page-bar]")].map((one) => one.getBoundingClientRect().bottom));
      // The caret always; the row under the paragraph too, unless that would take the caret under the bar.
      const forCaret = caret.bottom - limit;
      const forFoot = Math.min((foot?.bottom ?? 0) - limit, caret.top - bar - clear);
      const by = Math.max(forCaret, forFoot);
      if (by <= 0) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: by, behavior: calm ? "instant" : "smooth" });
    }, 350);
    return () => clearTimeout(timer);
  }, [count]);
  return null;
}
