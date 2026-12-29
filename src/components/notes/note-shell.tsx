"use client";

import { useRouter } from "next/navigation";
import { createContext, use, useLayoutEffect, useRef, useState } from "react";

import { undoFor } from "@/components/tags/undo";
import { land, lift, onScreen } from "@/lib/motion";
import { deleteKept, keep, type Kept } from "@/lib/notes/kept-deletes";
import type { Thing } from "@/lib/notes/kinds";

import { noteBack, offerNoteUndo } from "./note-delete";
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

const listOf: Record<Thing, string> = { primitive: "/notecards", source: "/sources", "atomic essay": "/essays", capture: "/inbox" };

/** The page the writer was on before this note, if it was one of the app's and not this note again. */
function cameFrom(noteId: string): string | null {
  // The Navigation API, where the browser has it; TypeScript's DOM types do not yet.
  const history = (window as Window & { navigation?: { currentEntry: { index: number } | null; entries(): { url: string | null }[] } }).navigation;
  const before = history?.currentEntry ? history.entries()[history.currentEntry.index - 1] : undefined;
  if (!before?.url || !URL.canParse(before.url)) return null;
  const url = new URL(before.url);
  if (url.origin !== window.location.origin || url.pathname.includes(noteId)) return null;
  return url.pathname + url.search;
}

/**
 * The note has gone, and the focus with it: it is put on the heading of the
 * page the writer lands on, so the next key is that page's, and a screen
 * reader says where they are.
 */
function focusPageHeading(noteId: string, tries = 40) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  // The router keeps pages the writer has left in the document, hidden: the heading wanted is the one in view.
  const heading = window.location.pathname.includes(noteId)
    ? null
    : [...document.querySelectorAll<HTMLElement>("main h1")].find((one) => one.checkVisibility());
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  } else if (tries > 0) window.setTimeout(() => focusPageHeading(noteId, tries - 1), 50);
}

/**
 * The note's page. Deleting takes the note off the screen at once and, as
 * soon as it has gone, takes the writer back to the page they came from, or
 * to the list it was in, where a toast says so and offers Undo for eight
 * seconds (Cmd or Ctrl+Z presses it), as deleting from a list does. An undo
 * puts the note back, all of it, and opens it again. Nothing asks first: the
 * undo is the way back. If the delete fails the note is shown again and the
 * page says so.
 */
export function NoteShell({ noteId, children }: { noteId: string; children: React.ReactNode }) {
  const router = useRouter();
  const [going, setGoing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const titleField = () => page.current?.querySelector<HTMLTextAreaElement>("textarea[aria-label=Title]");
  // Back by an undo, on a page drawn afresh or on this one shown again.
  useLayoutEffect(() => {
    if (!going) land(noteBack(noteId), titleField());
  });

  function remove(thing: Thing) {
    if (going) return;
    setError(null);
    const send = lift(titleField());
    setGoing(true);
    const page: Kept["page"] = { thing };
    // Words still on their way land first, so an undo brings back the latest.
    const ready = noteStore.whenSaved(noteId).then(() => {
      // A save still failing has words the server never got; an undo sends them again.
      page.words = noteStore.kept().find((kept) => kept.id === noteId)?.value;
    });
    const { kept, deleted } = deleteKept([noteId], { message: "", page }, ready);
    void deleted
      .then(([note]) => {
        if (!note) throw new Error("Not deleted");
        noteStore.stop(noteId);
        kept.until = Date.now() + undoFor;
        keep(kept);
        offerNoteUndo(kept, note, () => {
          // The router may have kept this page as it was left: it shows the note again.
          setGoing(false);
          router.push(`/notes/${noteId}`);
        });
        send(() => onScreen("[data-slot=toast]"));
        router.replace(cameFrom(noteId) ?? listOf[thing]);
        focusPageHeading(noteId);
      })
      .catch(() => {
        setGoing(false);
        setError("That didn't delete. Try again.");
      });
  }

  return (
    <DeleteContext value={remove}>
      {error && (
        <p role="alert" className="px-step-4 pt-step-4 md:px-step-5 text-sm text-destructive">
          {error}
        </p>
      )}
      <div ref={page} hidden={going} className="flex flex-1 flex-col">
        {children}
      </div>
    </DeleteContext>
  );
}
