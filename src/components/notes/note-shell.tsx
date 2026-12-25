"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useRef, useState } from "react";

import { offerUndo as offerUndoToast, undoFor, useUndoKey } from "@/components/tags/undo";
import { Toaster, ToastStack } from "@/components/ui/toast";
import { deleteNote, dropNoteImages, restoreNote, type DeletedNote } from "@/lib/notes/actions";
import { capital, type Thing } from "@/lib/notes/kinds";
import type { NoteFields } from "@/lib/notes/note-save";

import { noteStore } from "./note-store";

// How long an undo stays offered: as for a tag, eight seconds.
export { undoFor };

const DeleteContext = createContext<((thing: Thing) => void) | null>(null);

/** Deletes the note on this page, with an undo. For the note's own controls, which know what it is called now. */
export function useDeleteNote(): (thing: Thing) => void {
  const remove = use(DeleteContext);
  if (!remove) throw new Error("useDeleteNote is for a note inside NoteShell.");
  return remove;
}

// What went, and any words of it this browser had not managed to save.
type Gone = DeletedNote & { unsaved?: NoteFields };
type Pending = Promise<Gone | null>;

/**
 * The note's page. Deleting hides it at once and says so in a toast at the
 * foot of the page, as deleting a tag does, with an Undo that Cmd or Ctrl+Z
 * also presses, for eight seconds; the server follows behind. An undo shows
 * the note again at once, as it was, and puts it back behind. Left alone, the
 * delete stands and the page goes to Primitives, or from an atomic essay to
 * Atomic Essays. The note stays on the page, hidden, so an undo brings back
 * exactly what was on screen.
 */
export function NoteShell({ noteId, children }: { noteId: string; children: React.ReactNode }) {
  const router = useRouter();
  const [deleted, setDeleted] = useState<Thing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Pending | null>(null);
  const undone = useRef<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Always the latest: the toast outlives the render that raised it.
  const undoNow = useRef<(thing: Thing) => void>(() => {});
  useUndoKey();

  // The undo has run out: the image files go too.
  const finish = useCallback(() => {
    const done = pending.current;
    pending.current = null;
    void done
      ?.then((gone) => {
        if (gone?.images.length) void dropNoteImages(noteId, gone.images);
      })
      // The delete failed; remove() has said so.
      .catch(() => undefined);
  }, [noteId]);

  // Leaving the page while the undo is offered lets the delete stand.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      finish();
    },
    [finish],
  );

  // The undo runs out only once the delete has gone through, so a delete that fails is always said.
  function offerUndo(gone: Pending, thing: Thing) {
    pending.current = gone;
    setDeleted(thing);
    clearTimeout(timer.current);
    offerUndoToast({ title: `${capital(thing)} deleted`, undo: () => pending.current === gone && undoNow.current(thing) });
    void gone.then(
      () => {
        if (pending.current !== gone) return;
        timer.current = setTimeout(() => {
          finish();
          router.replace(thing === "atomic essay" ? "/essays" : "/notecards");
        }, undoFor);
      },
      () => undefined,
    );
  }

  function remove(thing: Thing) {
    setError(null);
    // Words still on their way land first, so an undo brings back the latest.
    const gone: Pending = noteStore
      .whenSaved(noteId)
      .then(() => deleteNote(noteId))
      .then((result) => {
        if (!result.deleted) throw new Error(result.error);
        // A save still failing has words the server never got; an undo sends them again.
        const unsaved = noteStore.kept().find((kept) => kept.id === noteId)?.value;
        // Already undone: the writer may be typing again, and those words wait for the note to come back.
        if (undone.current !== gone) noteStore.stop(noteId);
        return { ...result.deleted, unsaved };
      });
    gone.catch(() => {
      if (pending.current !== gone) return;
      clearTimeout(timer.current);
      pending.current = null;
      setDeleted(null);
      setError("That didn't delete. Try again.");
    });
    offerUndo(gone, thing);
  }

  function undo(thing: Thing) {
    clearTimeout(timer.current);
    const gone = pending.current;
    undone.current = gone;
    pending.current = null;
    setError(null);
    setDeleted(null);
    void gone
      ?.then(async (deletedNote) => {
        if (!deletedNote) return;
        const result = await restoreNote(deletedNote.snapshot);
        if (!result.error) {
          // The latest words: typed since the undo, or those a failing save never got there.
          const words = noteStore.kept().find((kept) => kept.id === noteId)?.value ?? deletedNote.unsaved;
          if (words) {
            noteStore.keep(noteId, words);
            void noteStore.save(noteId, words);
          }
          return;
        }
        setError(result.error);
        offerUndo(Promise.resolve(deletedNote), thing);
      })
      // The delete itself failed: the note never went, and remove() has said so.
      .catch(() => undefined);
  }

  useEffect(() => {
    undoNow.current = undo;
  });

  return (
    <DeleteContext value={remove}>
      <Toaster>
        {deleted && (
          // Where the note was, so the page is not blank while the toast offers the undo.
          <p role="status" className="px-5 py-16 text-center text-sm text-pretty text-muted-foreground">
            {capital(deleted)} deleted.
          </p>
        )}
        {error && (
          <p role="alert" className="px-5 pt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <div hidden={deleted !== null} className="flex flex-1 flex-col">
          {children}
        </div>
        {/* At the foot of the page, under the middle of the words. */}
        <ToastStack className="self-center" />
      </Toaster>
    </DeleteContext>
  );
}
