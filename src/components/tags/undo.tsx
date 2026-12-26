"use client";

import { useEffect } from "react";

import { Keys, withMod } from "@/components/command-menu/keys";
import { toast } from "@/components/ui/toast";
import type { KeptNote } from "@/lib/tags/actions";

/** How long the undo for a deleted or merged tag is offered. */
export const undoFor = 8000;

// The undo on offer, for Mod-Z. One at a time: a newer change takes its place.
let offer: { toastId: string; run: () => void } | null = null;

/** Says what was done in a toast, with an Undo that Mod-Z also presses. */
export function offerUndo({ title, description, undo }: { title: React.ReactNode; description?: string; undo: () => void }) {
  const run = () => {
    toast.close(toastId);
    if (offer?.toastId === toastId) offer = null;
    undo();
  };
  const toastId = toast.add({
    title,
    description,
    timeout: undoFor,
    onClose: () => {
      if (offer?.toastId === toastId) offer = null;
    },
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
  offer = { toastId, run };
  return toastId;
}

/** Mod-Z takes back the last delete or merge while its toast is up. */
export function useUndoKey() {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!offer || event.key.toLowerCase() !== "z" || !withMod(event)) return;
      // In a field, Mod-Z undoes typing.
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      offer.run();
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
