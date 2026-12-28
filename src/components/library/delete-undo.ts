"use client";

import { useEffect, useRef } from "react";

import { isEditable } from "@/components/inbox/editable";
import { isSaid, showStatus, type Status } from "@/components/shell/bar-status";
import { deleteNotes, dropNoteImages, restoreNotes, type DeletedNote } from "@/lib/notes/actions";

/** How long an undo stays offered, as on a note's own page. */
const undoFor = 6000;

type Item = { id: string; kind: string };

/** What one delete took: the notes gone, in the order they went, once each is known. */
type Gone = { ids: string[]; deleted: Promise<Taken[]>; /** Taken back before all had gone: the rest stay. */ stop: { now: boolean } };
type Taken = { id: string; note: DeletedNote };

// How many notes go in one request, and about how many letters of them come back in one: a request holds a million.
const perAsk = 20;
const lettersPerAsk = 400_000;

/** Deletes notes one after another. Those that would not go are left out of what comes back. */
async function deleteAll(ids: string[], stop: Gone["stop"]): Promise<Taken[]> {
  const taken: Taken[] = [];
  for (let at = 0; at < ids.length && !stop.now; at += perAsk) {
    const result = await deleteNotes(ids.slice(at, at + perAsk)).catch(() => null);
    if (!result) break;
    taken.push(...result.deleted);
    if (result.stopped) break;
  }
  return taken;
}

/**
 * Puts notes back, the last gone first, so each finds the ones it was linked
 * to when it went. Hands back those that did not come.
 */
async function restoreAll(taken: Taken[]): Promise<Taken[]> {
  const left = [...taken];
  while (left.length) {
    const ask: Taken[] = [];
    let letters = 0;
    while (left.length > ask.length && ask.length < perAsk) {
      const next = left[left.length - 1 - ask.length];
      letters += JSON.stringify(next.note.snapshot).length;
      if (ask.length && letters > lettersPerAsk) break;
      ask.push(next);
    }
    const result = await restoreNotes(ask.map((one) => one.note.snapshot)).catch(() => null);
    const back = result?.restored ?? 0;
    left.splice(left.length - back, back);
    if (back < ask.length) return left;
  }
  return left;
}

const saidOf = (items: Item[]) => (items.length === 1 ? `${items[0].kind} deleted.` : `${items.length.toLocaleString("en-GB")} deleted.`);

/**
 * Deleting notes from a list, one or many: they go from the list at once, the
 * bar says so and offers Undo for six seconds, and Mod-Z presses that Undo,
 * which puts back every one of them. Left alone, the delete stands and the
 * notes' image files go. The list hides and shows the rows itself, through
 * `hide` and `show`.
 */
export function useDeleteUndo({
  hide,
  show,
  settled,
  plainKey = false,
}: {
  hide: (ids: string[]) => void;
  /** Puts rows back: after an undo, or when their delete did not go through. */
  show: (ids: string[]) => void;
  /** The undo has run out and the delete stands. */
  settled?: () => void;
  /** On a page where Z takes back the last thing done: Z and Mod-Z press this Undo while the bar offers it, and are the page's otherwise. */
  plainKey?: boolean;
}) {
  const pending = useRef<Gone | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const undoRef = useRef<() => void>(() => undefined);
  const said = useRef<Status | null>(null);
  // Notes on their way back: the page asks before it closes on them.
  const returning = useRef(false);

  // The undo has run out, or another delete took its place.
  function finish(done: Gone) {
    if (pending.current === done) pending.current = null;
    void done.deleted.then((taken) => {
      for (const { id, note } of taken) if (note.images.length) void dropNoteImages(id, note.images);
    });
  }

  function offer(message: string, tone?: "error") {
    said.current = { message, tone, undo: () => undoRef.current(), keys: plainKey ? "Z" : undefined };
    showStatus(said.current);
  }

  function undo() {
    const done = pending.current;
    if (!done) return;
    clearTimeout(timer.current);
    pending.current = null;
    done.stop.now = true;
    const many = done.ids.length > 1;
    showStatus(many ? { message: "Putting them back…" } : null);
    show(done.ids);
    // The cursor goes to the first row that came back.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${done.ids[0]}"] a[data-row-link]`)?.focus()),
    );
    returning.current = true;
    void done.deleted.then(async (taken) => {
      const left = await restoreAll(taken);
      returning.current = false;
      if (!left.length) {
        if (many) showStatus((now) => (now?.message === "Putting them back…" ? null : now));
        return;
      }
      // What did not come back is kept, with its Undo, until it does.
      const ids = left.map((one) => one.id);
      hide(ids);
      if (pending.current) return showStatus({ message: "That didn't come back. Try again.", tone: "error" });
      pending.current = { ids, deleted: Promise.resolve(left), stop: { now: false } };
      offer(many ? `${ids.length.toLocaleString("en-GB")} didn't come back. Try again.` : "That didn't come back. Try again.", "error");
    });
  }

  useEffect(() => {
    undoRef.current = undo;
  });

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (returning.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);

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

  return function remove(what: Item | Item[]) {
    const items = Array.isArray(what) ? what : [what];
    if (!items.length) return;
    clearTimeout(timer.current);
    if (pending.current) finish(pending.current);
    const ids = items.map((item) => item.id);
    const stop = { now: false };
    const next: Gone = { ids, deleted: deleteAll(ids, stop), stop };
    pending.current = next;
    hide(ids);
    offer(saidOf(items));
    void next.deleted.then((taken) => {
      const gone = new Set(taken.map((one) => one.id));
      const kept = ids.filter((id) => !gone.has(id));
      if (kept.length) show(kept);
      if (pending.current !== next) return;
      next.ids = ids.filter((id) => gone.has(id));
      if (!taken.length) {
        pending.current = null;
        showStatus({ message: "That didn't delete. Try again.", tone: "error" });
        return;
      }
      if (kept.length) offer(`${taken.length.toLocaleString("en-GB")} deleted. ${kept.length.toLocaleString("en-GB")} didn't delete.`, "error");
      timer.current = setTimeout(() => {
        finish(next);
        showStatus((now) => (now === said.current ? null : now));
        settled?.();
      }, undoFor);
    });
  };
}
