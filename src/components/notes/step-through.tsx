"use client";

import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fromNotLinked, notLinked } from "@/lib/notes/note-input";
import { cn } from "@/lib/utils";

const orderKey = "hone:not-linked-order";

type Way = "previous" | "next";

// Where the arrows of the note on screen lead, for what else on its page goes on to the next.
let onward: string | undefined;

/** Where to go when this note leaves the list: the next one on it, or the list. */
export const goOnTo = () => (onward ? fromNotLinked(onward) : notLinked.href);

// The arrow just pressed. Its note's page goes with it, so the next one's arrow takes the cursor.
let pressed: Way | null = null;

/** The list's order as it was last shown in this tab, or null where it was not, or cannot be kept. */
export function keptOrder(): string | null {
  try {
    return window.sessionStorage.getItem(orderKey);
  } catch {
    return null;
  }
}

/** On the list: keeps its order in this tab, for the notes opened from it to step through. */
export function KeepOrder({ ids }: { ids: string[] }) {
  const order = ids.join(" ");
  useEffect(() => {
    try {
      window.sessionStorage.setItem(orderKey, order);
    } catch {
      // Private browsing: the notes step in their plain order.
    }
  }, [order]);
  return null;
}

/** The nearest note either side of this one in `order` that still has no links. */
export function besides(noteId: string, order: string[], unlinked: string[]): Record<Way, string | undefined> {
  const open = new Set(unlinked);
  const at = order.indexOf(noteId);
  return {
    previous: order.slice(0, Math.max(at, 0)).findLast((id) => open.has(id)),
    next: order.slice(at + 1).find((id) => open.has(id)),
  };
}

const nothing = () => () => {};

/**
 * In the bar of a primitive opened from "Not linked yet": the one before it
 * and the one after, in the order the list had, past any linked since. A step
 * takes this note's place in the browser's history, so Back is the list.
 */
export function StepThrough({ noteId, unlinked }: { noteId: string; unlinked: string[] }) {
  // Not known on the server, where neither arrow leads anywhere yet.
  const kept = useSyncExternalStore(nothing, keptOrder, () => undefined);
  const ready = kept !== undefined;
  const { previous, next } = besides(noteId, kept?.split(" ") ?? unlinked, unlinked);
  const group = useRef<HTMLDivElement>(null);

  const on = ready ? (next ?? previous) : undefined;
  useEffect(() => {
    onward = on;
    return () => {
      onward = undefined;
    };
  }, [on]);

  useEffect(() => {
    if (!ready || !pressed) return;
    const way = pressed;
    pressed = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const arrow = group.current?.querySelector<HTMLElement>(`a[data-step=${way}]`) ?? group.current?.querySelector<HTMLElement>("a[data-step]");
    arrow?.focus({ preventScroll: true });
  }, [ready]);

  return (
    <div ref={group} data-note-steps="" role="group" aria-label="Primitives not linked yet" className="flex items-center">
      <Step way="previous" to={ready ? previous : undefined} label="Previous primitive">
        <ArrowUpIcon aria-hidden="true" />
      </Step>
      <Step way="next" to={ready ? next : undefined} label="Next primitive">
        <ArrowDownIcon aria-hidden="true" />
      </Step>
    </div>
  );
}

function Step({ way, to, label, children }: { way: Way; to: string | undefined; label: string; children: React.ReactNode }) {
  if (!to) {
    return (
      <Button variant="muted" size="icon" disabled aria-label={label} className="max-md:size-11">
        {children}
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            replace
            href={fromNotLinked(to)}
            data-step={way}
            onClick={() => (pressed = way)}
            aria-label={label}
            className={cn(buttonVariants({ variant: "muted", size: "icon" }), "max-md:size-11")}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
