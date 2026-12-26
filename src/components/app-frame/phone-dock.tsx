"use client";

import { SearchIcon, SquarePenIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { openCommandMenu } from "@/components/command-menu/command-menu";
import { openCapture } from "@/components/inbox/editable";
import { Button } from "@/components/ui/button";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";

// What the writer types in: while the cursor is in one the keyboard is up, and the foot of the screen is the keyboard's.
const typedIn = "input:not([type=checkbox], [type=radio], [type=button], [type=file]), textarea, select, [contenteditable]:not([contenteditable=false])";

/**
 * A phone's dock (decision 0054): the two things done from anywhere, Search
 * and New capture, at the foot of the screen under a thumb, one tap from any
 * page. A computer has them at the top of its sidebar with their keys, and
 * no dock. The page fades out behind it, so a row scrolling under never
 * runs into its words. It steps away while the writer types, so it never rides the
 * keyboard over their words, and where the page has something of its own at
 * the foot of the screen (`data-hides-dock`). The room it takes is
 * `--dock-room` (globals.css), which the page, its toasts and a canvas's
 * tools stand clear of.
 *
 * It also tells the page how far the keyboard covers it, as
 * `--keyboard-inset`, where the browser draws the keyboard over the page.
 */
export function PhoneDock() {
  const keyboard = useKeyboardInset();
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (keyboard > 0) root.style.setProperty("--keyboard-inset", `${keyboard}px`);
    else root.style.removeProperty("--keyboard-inset");
    return () => {
      root.style.removeProperty("--keyboard-inset");
    };
  }, [keyboard]);

  useEffect(() => {
    const read = () => setTyping(document.activeElement?.matches(typedIn) ?? false);
    document.addEventListener("focusin", read);
    document.addEventListener("focusout", read);
    return () => {
      document.removeEventListener("focusin", read);
      document.removeEventListener("focusout", read);
    };
  }, []);

  return (
    <div
      data-phone-dock=""
      data-away={typing || keyboard > 0 || undefined}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-center gap-step-2 bg-linear-to-t from-background from-35% to-transparent pt-step-5 ps-[max(var(--spacing-step-4),var(--safe-start))] pe-[max(var(--spacing-step-4),var(--safe-end))] pb-[max(var(--spacing-step-3),var(--safe-bottom))] data-away:hidden md:hidden [html:has([data-hides-dock])_&]:hidden"
    >
      <Button
        variant="float"
        size="tap"
        aria-label="Search and commands"
        onClick={openCommandMenu}
        className="pointer-events-auto flex-1 justify-start gap-step-2"
      >
        <SearchIcon aria-hidden="true" strokeWidth={1.5} />
        Search
      </Button>
      <Button
        variant="float"
        size="icon-tap"
        aria-label="New capture"
        onClick={openCapture}
        className="pointer-events-auto"
      >
        <SquarePenIcon aria-hidden="true" strokeWidth={1.5} />
      </Button>
    </div>
  );
}
