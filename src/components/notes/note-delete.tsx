"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";

import { Keys, withMod } from "@/components/command-menu/keys";
import { useKeptDeletes } from "@/components/library/delete-undo";
import { undoFor } from "@/components/tags/undo";
import { createToasts, Toaster, ToastStack } from "@/components/ui/toast";
import { expectOn } from "@/lib/motion";
import { comeBack, keep, type Kept, settleLeft, stand, type Taken, timeLeft, watch } from "@/lib/notes/kept-deletes";
import { capital } from "@/lib/notes/kinds";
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

/** The name a note is expected back under, once its delete is undone. */
export const noteBack = (noteId: string) => `note:${noteId}`;

// The undo on offer, for Mod-Z. One at a time: a newer delete takes its place and stands.
let offer: { toastId: string; run: () => void } | null = null;

/** Sends the words of a note that is back which a failing save never got there. */
function sendWords({ id }: Taken, words: NoteFields | undefined) {
  const latest = noteStore.kept().find((kept) => kept.id === id)?.value ?? words;
  if (!latest) return;
  noteStore.keep(id, latest);
  void noteStore.save(id, latest);
}

/**
 * Says the note is deleted in a toast, with an Undo that Mod-Z also presses,
 * for eight seconds, as deleting a tag does. An undo puts the note back, all
 * of it, sends again any words a failing save never got there, and then
 * `reopen` opens it. Left alone, the delete stands and its image files go.
 */
export function offerNoteUndo(gone: Kept, note: Taken, reopen: () => void, timeout = undoFor) {
  let undone = false;
  const run = () => {
    if (undone) return;
    undone = true;
    expectOn(noteBack(note.id));
    // Kept as asked back before anything else, so a reload from here on finishes it.
    gone.undoing = true;
    keep(gone);
    toasts.close(toastId);
    if (offer?.toastId === toastId) offer = null;
    void comeBack(gone).then((left) => {
      if (left.length) return notBack(gone, note, reopen);
      sendWords(note, gone.page?.words);
      reopen();
    });
  };
  const toastId = toasts.add({
    title: `${capital(gone.page?.thing ?? "primitive")} deleted`,
    timeout,
    onClose: () => {
      if (offer?.toastId === toastId) offer = null;
      if (undone) return;
      // One asked back that has not come yet goes on being asked for.
      if (gone.undoing) void watch(gone);
      else stand(gone);
    },
    actionProps: {
      onClick: run,
      children: undoWords,
    },
  });
  offer = { toastId, run };
}

function notBack(gone: Kept, note: Taken, reopen: () => void) {
  toasts.add({ title: "That didn't come back. Try again.", type: "error", timeout: undoFor });
  offerNoteUndo(gone, note, reopen);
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
  const router = useRouter();
  // A note deleted from its own page just before a reload: its undo is finished, or offered for the rest of its time.
  const takeUp = useCallback(
    async (gone: Kept) => {
      const [note] = gone.taken;
      const reopen = () => {
        const href = `/notes/${note.id}`;
        // The router keeps saying a page is not here until its address changes, so the note's own is loaded again.
        if (window.location.pathname === href) return void noteStore.whenSaved(note.id).then(() => window.location.reload());
        router.push(href);
        router.refresh();
      };
      const left = await settleLeft(gone);
      if (left.length) return gone.undoing ? notBack(gone, note, reopen) : offerNoteUndo(gone, note, reopen, timeLeft(gone, undoFor));
      if (!gone.undoing) return;
      sendWords(note, gone.page?.words);
      router.refresh();
    },
    [router],
  );
  useKeptDeletes(takeUp);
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
