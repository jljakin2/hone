"use client";

import { XIcon } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { usePhoneWhileOpen } from "@/components/ui/drawer";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// Which of a page's panels is open. A store outside React, as the bar's status
// is: the button that opens a panel is in the bar, and the panel is in the
// page under it.
let current: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Opens the panel with this name, or with null closes whichever is open. */
export function showPanel(name: string | null) {
  if (current === name) return;
  current = name;
  for (const listener of listeners) listener();
}

/** Opens the panel, or closes it if it is the one open. */
export function togglePanel(name: string) {
  showPanel(current === name ? null : name);
}

/** The name of the panel that is open, if any. */
export function usePanel() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

/**
 * Details the page holds until they are asked for: an essay's outline, the
 * board's order. On a computer it stands at the page's right edge, under the
 * bar, and the page stays in use beside it; Escape or its button closes it. On
 * a phone it is a drawer from the bottom. It closes when its page is left.
 */
export function SidePanel({
  name,
  title,
  children,
}: {
  name: string;
  title: string;
  children: React.ReactNode;
}) {
  const open = usePanel() === name;
  const phone = usePhoneWhileOpen(open);

  useEffect(() => () => showPanel(null), []);
  useEffect(() => {
    if (!open || phone) return;
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape belongs first to whatever is open over the page: a menu, a dialog, the tries.
      if (
        document.querySelector(
          "[role=menu], [role=dialog], [role=listbox], [data-tries]",
        )
      )
        return;
      showPanel(null);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, phone]);

  if (phone) {
    return (
      <Sheet drawerOnPhone open={open} onOpenChange={(next) => !next && showPanel(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-step-4 pb-step-5">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }
  if (!open) return null;
  return (
    <aside
      aria-label={title}
      data-side-panel=""
      className="fixed end-0 top-under-bar bottom-0 z-10 flex w-80 flex-col border-s bg-background motion-safe:animate-in motion-safe:duration-150 motion-safe:fade-in-0 motion-safe:slide-in-from-right-2"
    >
      <div className="flex h-bar shrink-0 items-center justify-between ps-step-4 pe-step-2">
        <h2 className="text-ui font-medium text-balance">{title}</h2>
        <Button
          type="button"
          variant="bar"
          size="icon-sm"
          aria-label={`Close the ${title.toLowerCase()}`}
          onClick={() => showPanel(null)}
        >
          <XIcon aria-hidden="true" strokeWidth={1.5} />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-step-4 pb-step-5">
        {children}
      </div>
    </aside>
  );
}
