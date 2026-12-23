"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { deleteNote, dropNoteImages, restoreNote, type DeletedNote } from "@/lib/notes/actions";
import type { ListedNote } from "@/lib/notes/queries";

import { NoteRow } from "./note-list";
import { undoFor } from "./note-shell";

export type LooseEnd = ListedNote & { untouched: string };

type Gone = { id: string; deleted: Promise<DeletedNote> };

/**
 * The notes tied to nothing, each with how long it has sat. Deleting one
 * hides it at once and offers an undo for six seconds, as on the note's page;
 * left alone, the delete stands and its image files go.
 */
export function LooseEnds({ notes }: { notes: LooseEnd[] }) {
  const router = useRouter();
  const [gone, setGone] = useState<Gone | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Deleted here and not yet gone from the list the server sends.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef<Gone | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const undoButton = useRef<HTMLButtonElement>(null);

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

  // Leaving the list while the undo is offered lets the delete stand.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current) finish(pending.current);
    },
    [],
  );

  useEffect(() => {
    if (gone) undoButton.current?.focus();
  }, [gone]);

  function remove(id: string) {
    clearTimeout(timer.current);
    if (pending.current) finish(pending.current);
    setError(null);
    const deleted = deleteNote(id).then((result) => {
      if (!result.deleted) throw new Error(result.error);
      return result.deleted;
    });
    const next: Gone = { id, deleted };
    pending.current = next;
    setGone(next);
    setHidden((ids) => new Set(ids).add(id));
    deleted.then(
      () => {
        if (pending.current !== next) return;
        timer.current = setTimeout(() => {
          finish(next);
          setGone(null);
          router.refresh();
        }, undoFor);
      },
      () => {
        if (pending.current !== next) return;
        pending.current = null;
        setGone(null);
        show(id);
        setError("That didn't delete. Try again.");
      },
    );
  }

  function show(id: string) {
    setHidden((ids) => {
      const next = new Set(ids);
      next.delete(id);
      return next;
    });
  }

  function undo() {
    const done = pending.current;
    if (!done) return;
    clearTimeout(timer.current);
    pending.current = null;
    setGone(null);
    show(done.id);
    void done.deleted.then(
      async (deleted) => {
        const result = await restoreNote(deleted.snapshot);
        if (result.error) {
          setHidden((ids) => new Set(ids).add(done.id));
          setError(result.error);
        }
      },
      () => undefined,
    );
  }

  const shown = notes.filter((note) => !hidden.has(note.id));

  return (
    <div className="flex flex-col gap-2">
      <p className="px-3 text-sm text-pretty text-muted-foreground">
        {shown.length === 1 ? "1 loose end" : `${shown.length} loose ends`}: tied to nothing and in no atomic essay,
        longest untouched first.
      </p>
      {gone && (
        <p role="status" className="flex items-center gap-2 px-3 text-sm text-muted-foreground">
          Primitive deleted.
          <Button ref={undoButton} type="button" variant="link" size="xs" onClick={undo}>
            Undo
          </Button>
        </p>
      )}
      {error && (
        <p role="alert" className="px-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul aria-label="Loose ends" className="flex flex-col gap-px">
        {shown.map((note) => (
          <li key={note.id} className="flex items-center gap-1">
            <NoteRow
              note={note}
              when={<time dateTime={note.updatedAt}>Untouched for {note.untouched}</time>}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-tap"
              aria-label={`Delete ${note.title}`}
              className="shrink-0"
              onClick={() => remove(note.id)}
            >
              <Trash2Icon aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
