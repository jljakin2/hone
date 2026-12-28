"use client";

import { useEffect } from "react";

import { Keys, withMod } from "@/components/command-menu/keys";
import { toast } from "@/components/ui/toast";
import type { KeptNote } from "@/lib/tags/actions";

/** How long the undo for a deleted or merged tag is offered. */
export const undoFor = 8000;

// The undos on offer, for Mod-Z, the newest last. One never takes another's place: each has its own toast and its own time.
const offers: { toastId: string; run: () => void }[] = [];

function withdraw(toastId: string) {
  const at = offers.findIndex((one) => one.toastId === toastId);
  if (at >= 0) offers.splice(at, 1);
}

/**
 * Says what was done in a toast, with an Undo that Mod-Z also presses.
 * `dismiss` names the toast's close button when closing it gives something up.
 */
export function offerUndo({
  title,
  description,
  undo,
  dismiss,
}: {
  title: React.ReactNode;
  description?: string;
  undo: () => void;
  dismiss?: string;
}) {
  const run = () => {
    toast.close(toastId);
    withdraw(toastId);
    undo();
  };
  const toastId: string = toast.add({
    title,
    description,
    timeout: undoFor,
    data: { dismiss },
    onClose: () => withdraw(toastId),
    actionProps: {
      onClick: run,
      children: (
        <>
          Undo
          <Keys keys="Mod-Z" joined className="max-md:hidden" />
        </>
      ),
    },
  });
  offers.push({ toastId, run });
  return toastId;
}

/** Mod-Z takes back the last delete or merge while its toast is up, then the one before it. */
export function useUndoKey() {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const newest = offers.at(-1);
      // A list on the page may have taken the press for a delete of its own.
      if (!newest || event.defaultPrevented || event.key.toLowerCase() !== "z" || !withMod(event)) return;
      // In a field, Mod-Z undoes typing: except in an empty one that says the cursor only rests there (`data-undo-through`).
      const field = event.target instanceof HTMLElement ? event.target.closest("input, textarea, [contenteditable]") : null;
      const resting = field instanceof HTMLTextAreaElement && field.dataset.undoThrough !== undefined && field.value === "";
      if (field && !resting) return;
      event.preventDefault();
      newest.run();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/**
 * After a merge is undone: says which notes were edited since the merge and
 * so still hold a link the merge made, with a way to the first of them.
 */
export function tellKept(kept: KeptNote[], target: string, open: (noteId: string) => void) {
  if (kept.length === 0) return;
  const others = kept.length - 1;
  const firstNote = kept.find((one) => one.id !== null);
  const toastId = toast.add({
    title: `${kept.length === 1 ? "1 edited note" : `${kept.length.toLocaleString("en-GB")} edited notes`} kept ${kept.length === 1 ? "its" : "their"} link to “${target}”`,
    description: `“${kept[0].title}”${others ? ` and ${others.toLocaleString("en-GB")} ${others === 1 ? "other" : "others"}` : ""}`,
    timeout: 12000,
    actionProps: firstNote?.id
      ? {
          onClick: () => {
            toast.close(toastId);
            if (firstNote.id) open(firstNote.id);
          },
          children: "Open note",
        }
      : undefined,
  });
}
