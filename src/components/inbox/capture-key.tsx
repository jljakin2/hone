"use client";

import { useEffect } from "react";

import { takeEarlyKey } from "./early-key";
import { giveBack, holdKeys, isEditable, openCapture, type HeldKey } from "./editable";

/**
 * N, from any page, opens the capture in place with the cursor in it, and
 * nothing typed after it is lost while it opens. Only when the writer is not
 * typing, holds no other key and has no menu or other dialog open.
 */
export function CaptureKey() {
  useEffect(() => {
    const open = (early?: HeldKey[]) => {
      // The capture itself, still closing, is no reason not to open it again.
      if (document.querySelector('[role="dialog"]:not([data-capture-dialog]):not([data-slot="toast"]), [role="alertdialog"], [role="menu"]')) return false;
      holdKeys(early);
      openCapture();
      return true;
    };
    const press = (event: KeyboardEvent) => {
      if (event.key !== "n" && event.key !== "N") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat || event.isComposing) return;
      if (isEditable(event.target) || isEditable(document.activeElement)) return;
      if (open()) event.preventDefault();
    };
    // An N pressed while the page was still loading, and what was typed after it.
    const early = takeEarlyKey();
    // Should the capture not open after all, what was typed goes to the field the writer is in.
    if (early && (isEditable(document.activeElement) || !open(early))) giveBack(early);
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  return null;
}
