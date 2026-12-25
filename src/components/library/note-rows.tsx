"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { showStatus } from "@/components/shell/bar-status";
import { type RowColumns, type RowItem, Rows, type RowSection } from "@/components/shell/row";
import { deleteNote, dropNoteImages, restoreNote, type DeletedNote } from "@/lib/notes/actions";

/** How long an undo stays offered, as on a note's own page. */
const undoFor = 6000;

type Gone = { id: string; deleted: Promise<DeletedNote> };

/**
 * A list of notes read on the server. Deleting one hides it at once and offers
 * an undo in the bar for six seconds, as on the note's page; left alone, the
 * delete stands and its image files go.
 */
export function NoteRows({
  label,
  sections,
  now,
  columns,
}: {
  label: string;
  sections: RowSection[];
  now: number;
  columns?: RowColumns;
}) {
  const router = useRouter();
  // Deleted here and not yet gone from the list the server sends.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const pending = useRef<Gone | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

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
      showStatus(null);
    },
    [],
  );

  const show = (id: string) =>
    setHidden((ids) => {
      const next = new Set(ids);
      next.delete(id);
      return next;
    });

  function undo() {
    const done = pending.current;
    if (!done) return;
    clearTimeout(timer.current);
    pending.current = null;
    showStatus(null);
    show(done.id);
    void done.deleted.then(
      async (deleted) => {
        const result = await restoreNote(deleted.snapshot);
        if (result.error) {
          setHidden((ids) => new Set(ids).add(done.id));
          showStatus({ message: result.error, tone: "error" });
        }
      },
      () => undefined,
    );
  }

  function remove(item: RowItem) {
    clearTimeout(timer.current);
    if (pending.current) finish(pending.current);
    const deleted = deleteNote(item.id).then((result) => {
      if (!result.deleted) throw new Error(result.error);
      return result.deleted;
    });
    const next: Gone = { id: item.id, deleted };
    pending.current = next;
    setHidden((ids) => new Set(ids).add(item.id));
    showStatus({ message: `${item.kind} deleted.`, undo });
    deleted.then(
      () => {
        if (pending.current !== next) return;
        timer.current = setTimeout(() => {
          finish(next);
          showStatus(null);
          router.refresh();
        }, undoFor);
      },
      () => {
        if (pending.current !== next) return;
        pending.current = null;
        show(item.id);
        showStatus({ message: "That didn't delete. Try again.", tone: "error" });
      },
    );
  }

  const shown = sections
    .map((section) => ({ ...section, items: section.items.filter((item) => !hidden.has(item.id)) }))
    .filter((section) => section.items.length > 0);

  return <Rows label={label} sections={shown} now={now} columns={columns} onRemove={remove} />;
}
