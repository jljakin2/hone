"use client";

import { useSyncExternalStore } from "react";

import { Kbd, KbdGroup } from "@/components/ui/kbd";

export const isMac = () => typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.platform);

const subscribeToNothing = () => () => {};

/** Whether this is a Mac, read in the browser; the server draws Ctrl. */
export function useMac() {
  return useSyncExternalStore(subscribeToNothing, isMac, () => false);
}

/** Whether the key held is Cmd on a Mac, Ctrl elsewhere, and no other modifier but Shift if asked for. */
export function withMod(event: KeyboardEvent, { shift = false } = {}) {
  const mac = isMac();
  return (
    (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) &&
    !event.altKey &&
    event.shiftKey === shift
  );
}

/** A shortcut, written `Mod-Shift-L`, as this computer's keys: ⌘ ⇧ L on a Mac, Ctrl Shift L elsewhere. */
export function Keys({ keys, className }: { keys: string; className?: string }) {
  const mac = useMac();
  const parts = keys.split("-").map((part) => ({ Mod: mac ? "⌘" : "Ctrl", Shift: mac ? "⇧" : "Shift" })[part] ?? part);
  const spoken = keys
    .split("-")
    .map((part) => ({ Mod: mac ? "Command" : "Control", "\\": "Backslash" })[part] ?? part)
    .join(" ");
  return (
    <KbdGroup className={className}>
      {parts.map((part, index) => (
        <Kbd key={index} aria-hidden="true">
          {part}
        </Kbd>
      ))}
      <span className="sr-only">{spoken}</span>
    </KbdGroup>
  );
}
