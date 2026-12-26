"use client";

import { useRef } from "react";

import { Drawer, DrawerContent, DrawerTitle, SheetHandle, usePhoneWhileOpen } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A list to pick from, with a field to search it: a popover by its opener on
 * a computer, and a drawer from the bottom of a phone, sat on the keyboard, as
 * every menu is there (decision 0021). Focus goes back to the opener. A panel
 * of settings (`panel`: the graph's Layers, the board's cards in waiting) is
 * the same two things, padded as a popover is and scrolling inside the sheet.
 */
export function Picker({
  open,
  onOpenChange,
  trigger,
  title,
  align = "start",
  side,
  sideOffset,
  anchor,
  panel = false,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opens it. */
  trigger: React.ReactElement<Record<string, unknown>>;
  /** What the drawer is called, for a screen reader. */
  title: string;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
  sideOffset?: number;
  /** Not a list with its own surface: the popover keeps its padding, and the sheet pads and scrolls what it holds. */
  panel?: boolean;
  /** What the popover lines up with, when that is more than its opener. */
  anchor?: React.RefObject<HTMLElement | null>;
  className?: string;
  children: React.ReactNode;
}) {
  const phone = usePhoneWhileOpen(open);
  const opener = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Popover open={open && !phone} onOpenChange={onOpenChange}>
        <PopoverTrigger ref={opener} render={trigger} />
        <PopoverContent flush={!panel} align={align} side={side} sideOffset={sideOffset} anchor={anchor} className={className ?? "w-80"}>
          {!phone && children}
        </PopoverContent>
      </Popover>
      {phone && (
        <Drawer open={open} onOpenChange={onOpenChange}>
          <DrawerContent finalFocus={opener} onKeyboard={!panel}>
            <DrawerTitle className="sr-only">{title}</DrawerTitle>
            <SheetHandle />
            {panel ? (
              <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-step-2 pb-[max(var(--spacing-step-2),var(--safe-bottom))] text-base">{children}</div>
            ) : (
              children
            )}
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
