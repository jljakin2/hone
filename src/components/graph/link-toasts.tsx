"use client";

import { useEffect } from "react";

import { Keys, withMod } from "@/components/command-menu/keys";
import { showStatus, type Status } from "@/components/shell/bar-status";
import { undoFor } from "@/components/tags/undo";
import { createToasts, Toaster, ToastStack } from "@/components/ui/toast";

// Toasts of the graph's own, so an undo offered here is never pressed from another page.
const toasts = createToasts();

// Those up now, the newest last, with the undo Mod-Z presses.
let showing = false;
let up: { toastId: string; run?: () => void }[] = [];

function raise(options: Omit<Parameters<typeof toasts.add>[0], "onClose">, run?: () => void) {
  const toastId: string = toasts.add({
    ...options,
    timeout: undoFor,
    onClose: () => {
      up = up.filter((one) => one.toastId !== toastId);
    },
  });
  up.push({ toastId, run });
  return () => toasts.close(toastId);
}

/** Says what was done, with an Undo that Mod-Z also presses. Gives the way to take the offer back. */
export function offerLinkUndo(title: string, description: string, undo: () => void) {
  const run = () => {
    close();
    undo();
  };
  const close = raise(
    {
      title,
      description,
      actionProps: {
        onClick: run,
        children: (
          <>
            Undo
            <Keys keys="Mod-Z" joined className="max-md:hidden" />
          </>
        ),
      },
    },
    run,
  );
  return close;
}

/** Says what went wrong, or in the bar when the writer has gone on to another page. */
export function sayLink(message: string) {
  if (showing) return void raise({ title: message });
  const status: Status = { message, tone: "error" };
  showStatus(status);
  setTimeout(() => showStatus((now) => (now === status ? null : now)), undoFor);
}

/** At the foot of the graph: what was just linked or unlinked. */
export function LinkToasts() {
  useEffect(() => {
    // Back on a page the browser kept: what was offered before leaving has run out.
    for (const { toastId } of up) toasts.close(toastId);
    up = [];
    showing = true;
    function onKey(event: KeyboardEvent) {
      const newest = up.findLast((one) => one.run);
      if (!newest?.run || event.defaultPrevented || event.key.toLowerCase() !== "z" || !withMod(event)) return;
      // In a field, Mod-Z undoes typing.
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      newest.run();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      showing = false;
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col px-3">
      <Toaster toastManager={toasts}>
        <ToastStack className="self-center" />
      </Toaster>
    </div>
  );
}
