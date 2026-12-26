"use client";

import { useRef } from "react";

import { Drawer, DrawerContent, DrawerTitle, usePhoneWhileOpen } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A list to pick from, with a field to search it: a popover by its opener on
 * a computer, and a drawer from the bottom of a phone, sat on the keyboard, as
 * every menu is there (decision 0021). Focus goes back to the opener.
 */
export function Picker({
  open,
  onOpenChange,
  trigger,
  title,
  align = "start",
  anchor,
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
        <PopoverContent flush align={align} anchor={anchor} className={className ?? "w-80"}>
          {!phone && children}
        </PopoverContent>
      </Popover>
      {phone && (
        <Drawer open={open} onOpenChange={onOpenChange}>
          <DrawerContent finalFocus={opener} onKeyboard>
            <DrawerTitle className="sr-only">{title}</DrawerTitle>
            {children}
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
