"use client";

import { useEffect } from "react";

import { Keys, withMod } from "@/components/command-menu/keys";
import { undoFor } from "@/components/tags/undo";
import { createToasts, Toaster, ToastStack } from "@/components/ui/toast";
import { expectOn } from "@/lib/motion";
import { dropNoteImages, restoreNote, type DeletedNote } from "@/lib/notes/actions";
import { capital, type Thing } from "@/lib/notes/kinds";
import type { NoteFields } from "@/lib/notes/note-save";

import { noteStore } from "./note-store";

// A deleted note's toast outlives its page: the writer is back on the list they came from while the undo is still offered.
// The toasts have a manager of their own, so the app's frame can hold them whatever page is on screen.
const toasts = createToasts();

const undoWords = (
  <>
    Undo
    <Keys keys="Mod-Z" joined className="max-md:hidden" />
  </>
);

/** What went: the note as it was, and any words of it this browser had not managed to save. */
export type Gone = DeletedNote & { id: string; thing: Thing; unsaved?: NoteFields };

/** The name a note is expected back under, once its delete is undone. */
export const noteBack = (noteId: string) => `note:${noteId}`;

// The undo on offer, for Mod-Z. One at a time: a newer delete takes its place and stands.
let offer: { toastId: string; run: () => void } | null = null;

/**
 * Says the note is deleted in a toast, with an Undo that Mod-Z also presses,
 * for eight seconds, as deleting a tag does. An undo puts the note back, all
 * of it, sends again any words a failing save never got there, and then
 * `reopen` opens it. Left alone, the delete stands and its image files go.
 */
export function offerNoteUndo(gone: Gone, reopen: () => void) {
  let undone = false;
  const stands = () => {
    if (undone) return;
    if (gone.images.length) void dropNoteImages(gone.id, gone.images);
  };
  const run = () => {
    undone = true;
    expectOn(noteBack(gone.id));
    toasts.close(toastId);
    if (offer?.toastId === toastId) offer = null;
    void restoreNote(gone.snapshot).then(
      (result) => {
        if (result.error) {
          toasts.add({ title: result.error, type: "error", timeout: undoFor });
          offerNoteUndo(gone, reopen);
          return;
        }
        // The latest words: those a failing save never got there.
        const words = noteStore.kept().find((kept) => kept.id === gone.id)?.value ?? gone.unsaved;
        if (words) {
          noteStore.keep(gone.id, words);
          void noteStore.save(gone.id, words);
        }
        reopen();
      },
      () => offerNoteUndo(gone, reopen),
    );
  };
  const toastId = toasts.add({
    title: `${capital(gone.thing)} deleted`,
    timeout: undoFor,
    onClose: () => {
      if (offer?.toastId === toastId) offer = null;
      stands();
    },
    actionProps: {
      onClick: run,
      children: undoWords,
    },
  });
  offer = { toastId, run };
}

/** Says what was unlinked in the same place, with the same Undo and its key: it stands over the panel, which is a sheet on a phone. */
export function offerUnlinkUndo(title: string, undo: () => void) {
  const run = () => {
    toasts.close(toastId);
    undo();
  };
  const toastId: string = toasts.add({
    title: "Unlinked",
    description: title,
    timeout: undoFor,
    onClose: () => {
      if (offer?.toastId === toastId) offer = null;
    },
    actionProps: { onClick: run, children: undoWords },
  });
  offer = { toastId, run };
}

/** In the app's frame: where a deleted note's toast shows, at the foot of whatever page is on screen, and Mod-Z for its Undo. */
export function NoteToasts() {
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
  return (
    <Toaster toastManager={toasts}>
      <ToastStack className="self-center" />
    </Toaster>
  );
}
