"use client";

import { useEffect, useRef } from "react";

import { isEditable } from "@/components/inbox/editable";
import { isSaid, showStatus, type Status } from "@/components/shell/bar-status";
import { deleteNote, dropNoteImages, restoreNote, type DeletedNote } from "@/lib/notes/actions";

/** How long an undo stays offered, as on a note's own page. */
const undoFor = 6000;

type Gone = { id: string; deleted: Promise<DeletedNote> };

/**
 * Deleting a note from a list: it goes from the list at once, the bar says so
 * and offers Undo for six seconds, and Mod-Z presses that Undo. Left alone,
 * the delete stands and the note's image files go. The list hides and shows
 * the row itself, through `hide` and `show`.
 */
export function useDeleteUndo({
  hide,
  show,
  settled,
  plainKey = false,
}: {
  hide: (id: string) => void;
  /** Puts the row back: after an undo, or when the delete did not go through. */
  show: (id: string) => void;
  /** The undo has run out and the delete stands. */
  settled?: () => void;
  /** On a page where Z takes back the last thing done: Z and Mod-Z press this Undo while the bar offers it, and are the page's otherwise. */
  plainKey?: boolean;
}) {
  const pending = useRef<Gone | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const undoRef = useRef<() => void>(() => undefined);
  const said = useRef<Status | null>(null);

  // The undo has run out, or another delete took its place.
  function finish(done: Gone) {
    if (pending.current === done) pending.current = null;
    void done.deleted.then(
      (deleted) => {
        if (deleted.images.length) void dropNoteImages(done.id, deleted.images);
      },
      () => undefined,
    );
  }

  function undo() {
    const done = pending.current;
    if (!done) return;
    clearTimeout(timer.current);
    pending.current = null;
    showStatus(null);
    show(done.id);
    // The cursor goes to the row that came back.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${done.id}"] a[data-row-link]`)?.focus()),
    );
    void done.deleted.then(
      async (deleted) => {
        const result = await restoreNote(deleted.snapshot);
        if (result.error) {
          hide(done.id);
          showStatus({ message: result.error, tone: "error" });
        }
      },
      () => undefined,
    );
  }

  useEffect(() => {
    undoRef.current = undo;
  });

  useEffect(() => {
    // Mod-Z takes the delete back while its Undo is offered. In a field it undoes typing.
    function key(event: KeyboardEvent) {
      if (!pending.current || event.key.toLowerCase() !== "z" || event.shiftKey || event.altKey) return;
      if (plainKey ? !isSaid(said.current) : !(event.metaKey || event.ctrlKey)) return;
      if (isEditable(event.target)) return;
      event.preventDefault();
      undoRef.current();
    }
    // Before the page's own Z, whichever of the two began to listen first.
    window.addEventListener("keydown", key, plainKey);
    // Leaving the list while the undo is offered lets the delete stand.
    return () => {
      window.removeEventListener("keydown", key, plainKey);
      clearTimeout(timer.current);
      if (pending.current) finish(pending.current);
      // The page round the list may have just said something of its own.
      showStatus((now) => (plainKey && now !== said.current ? now : null));
    };
  }, [plainKey]);

  return function remove(item: { id: string; kind: string }) {
    clearTimeout(timer.current);
    if (pending.current) finish(pending.current);
    const deleted = deleteNote(item.id).then((result) => {
      if (!result.deleted) throw new Error(result.error);
      return result.deleted;
    });
    const next: Gone = { id: item.id, deleted };
    pending.current = next;
    hide(item.id);
    said.current = { message: `${item.kind} deleted.`, undo: () => undoRef.current(), keys: plainKey ? "Z" : undefined };
    showStatus(said.current);
    deleted.then(
      () => {
        if (pending.current !== next) return;
        timer.current = setTimeout(() => {
          finish(next);
          showStatus((now) => (now === said.current ? null : now));
          settled?.();
        }, undoFor);
      },
      () => {
        if (pending.current !== next) return;
        pending.current = null;
        show(item.id);
        showStatus({ message: "That didn't delete. Try again.", tone: "error" });
      },
    );
  };
}
