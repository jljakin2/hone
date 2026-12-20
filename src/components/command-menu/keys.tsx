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

/**
 * A shortcut, written `Mod-Shift-L` or as CodeMirror does (`Mod-b`), as this
 * computer's keys: ⌘ ⇧ L on a Mac, Ctrl Shift L elsewhere; Alt is ⌥ on a Mac. `joined`, where room is short,
 * puts them in one key as each system writes them: ⌘⇧L, or Ctrl+Shift+L.
 */
export function Keys({ keys, className, joined = false }: { keys: string; className?: string; joined?: boolean }) {
  const mac = useMac();
  const parts = keys
    .split("-")
    .map((part) => ({ Mod: mac ? "⌘" : "Ctrl", Alt: mac ? "⌥" : "Alt", Shift: mac ? "⇧" : "Shift" })[part] ?? (part.length === 1 ? part.toUpperCase() : part));
  const spoken = keys
    .split("-")
    .map((part) => ({ Mod: mac ? "Command" : "Control", Alt: mac ? "Option" : "Alt", "\\": "Backslash" })[part] ?? part)
    .join(" ");
  return (
    <KbdGroup className={className}>
      {joined ? (
        <Kbd aria-hidden="true">{parts.join(mac ? "" : "+")}</Kbd>
      ) : (
        parts.map((part, index) => (
          <Kbd key={index} aria-hidden="true">
            {part}
          </Kbd>
        ))
      )}
      <span className="sr-only">{spoken}</span>
    </KbdGroup>
  );
}
