"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { takeEarlyKey } from "./early-key";
import { focusCapture, isEditable } from "./editable";

/**
 * N, from any page, opens the inbox with the cursor in the empty space. Only
 * when the writer is not typing, holds no other key and has no menu or
 * dialog open.
 */
export function CaptureKey() {
  const router = useRouter();
  useEffect(() => {
    const open = () => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return false;
      if (!focusCapture()) router.push("/inbox");
      return true;
    };
    const press = (event: KeyboardEvent) => {
      if (event.key !== "n" && event.key !== "N") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat || event.isComposing) return;
      if (isEditable(event.target) || isEditable(document.activeElement)) return;
      if (open()) event.preventDefault();
    };
    // An N pressed while the page was still loading.
    if (takeEarlyKey() && !isEditable(document.activeElement)) open();
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [router]);
  return null;
}
