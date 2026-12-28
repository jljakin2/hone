"use client";

import { useEffect, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { isSaid, offerStatus, showStatus, type Status } from "@/components/shell/bar-status";
import { currentScope, onScope } from "@/lib/kept-store";
import { aboutToMove, statusLine } from "@/lib/motion";
import { deleteNotes, dropNoteImages, notesHere, restoreNotes, type DeletedNote } from "@/lib/notes/actions";

/** How long the undo of a delete stays offered: long enough to do something else first and then miss the notes. */
const undoFor = 30_000;

type Item = { id: string; kind: string };

type Taken = { id: string; note: DeletedNote };
/** What one delete took: the notes gone, in the order they went, once each is known. */
type Gone = {
  ids: string[];
  deleted: Promise<Taken[]>;
  /** Taken back before all had gone: the rest stay. */
  stop: { now: boolean };
  /** The page it was done on. */
  path: string;
  /** The list it was done from, or null for one offered again after a reload. */
  from: Screen | null;
};

/** A list that deletes, as it is drawn now. */
type Screen = {
  hide: (ids: string[]) => void;
  /** Puts rows back: after an undo, or when their delete did not go through. */
  show: (ids: string[]) => void;
  /** Reads the list again: the delete stands, or its notes are back. */
  settled?: () => void;
  /** On a page where Z takes back the last thing done: Z and Mod-Z press this Undo while the bar offers it, and are the page's otherwise. */
  plainKey?: boolean;
};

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

/** Those of them that are not there now, as the server has it. If it cannot be asked, all of them. */
async function stillGone(taken: Taken[]): Promise<Taken[]> {
  const here = new Set<string>();
  try {
    for (let at = 0; at < taken.length; at += 100) for (const id of await notesHere(taken.slice(at, at + 100).map((one) => one.id))) here.add(id);
  } catch {
    // Offline, say. What it did answer stands.
  }
  return taken.filter((one) => !here.has(one.id));
}

/** Puts notes back until all are there or no more will come. One that an undo cut off by a reload is still putting back counts as back. */
async function bringBack(taken: Taken[]): Promise<Taken[]> {
  let left = taken;
  while (left.length) {
    const before = left.length;
    left = await restoreAll(left);
    if (left.length) left = await stillGone(left);
    if (left.length === before) break;
  }
  return left;
}

const notBack = (count: number, many: boolean) => (many ? `${count.toLocaleString("en-GB")} didn't come back. Try again.` : "That didn't come back. Try again.");

const saidOf = (items: Item[]) => (items.length === 1 ? `${items[0].kind} deleted.` : `${items.length.toLocaleString("en-GB")} deleted.`);

// The delete that can be taken back belongs to the page, not to the list it was
// done from. A list is drawn afresh whenever the server sends the page again,
// which can be the moment after a delete, and an undo that went with the old
// list would leave the notes gone for good.
let pending: Gone | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let said: Status | null = null;
/** The lists on the page now. */
const screens = new Set<Screen>();

const keptKey = "hone:deleted:";
type Kept = { path: string; message: string; taken: Taken[]; /** Undo was pressed: they are to come back, whatever cut it off. */ undoing?: boolean };

/** Keeps what was deleted in this tab while it can be taken back, so a reload offers it again. */
function keep(kept: Kept | null) {
  const scope = currentScope();
  if (!scope) return;
  try {
    if (kept) window.sessionStorage.setItem(keptKey + scope, JSON.stringify(kept));
    else window.sessionStorage.removeItem(keptKey + scope);
  } catch {
    // No room, or no storage: the undo is still offered on this page.
  }
}

// The kept delete being checked with the server, so two lists on a page ask once.
let reviving = false;

/**
 * Takes up again what a reload cut off. What this tab kept may be out of date:
 * the server is asked first which of the notes are gone, and one it has is
 * never hidden or spoken of. An undo that was under way is finished; a delete
 * is offered back.
 */
async function revive() {
  const scope = currentScope();
  // While notes are on their way out or back, this page knows about them itself.
  if (pending || reviving || moving || !scope) return;
  const read = () => {
    try {
      return window.sessionStorage.getItem(keptKey + scope);
    } catch {
      return null;
    }
  };
  const was = read();
  let kept: Kept | null = null;
  try {
    kept = JSON.parse(was ?? "null") as Kept | null;
  } catch {
    // Nothing that can be read.
  }
  if (!kept || kept.path !== window.location.pathname) return;
  const { message, path, undoing } = kept;
  const all = kept.taken.length;
  reviving = true;
  let taken = await stillGone(kept.taken);
  if (undoing && taken.length) {
    const back = bringBack(taken);
    whileMoving(back);
    taken = await back;
  }
  reviving = false;
  // The page may have been read before the last of them came back.
  if (taken.length < all) for (const screen of screens) screen.settled?.();
  // Another delete was done meanwhile, and what is kept is that one's now.
  if (pending || read() !== was) return;
  if (!taken.length) return keep(null);
  // Left for another page: this delete stands, as any does then.
  if (path !== window.location.pathname) return;
  pending = { ids: taken.map((one) => one.id), deleted: Promise.resolve(taken), stop: { now: false }, path, from: null };
  for (const screen of screens) screen.hide(pending.ids);
  const says = undoing ? notBack(taken.length, all > 1) : taken.length === all ? message : `${taken.length.toLocaleString("en-GB")} deleted.`;
  keep({ path, message: says, taken, undoing });
  offer(says, undoing ? "error" : undefined);
  runOut(pending);
}

// Notes on their way out or back: the page asks before it closes on them.
let moving = 0;
function guard(event: BeforeUnloadEvent) {
  event.preventDefault();
}
function whileMoving(work: Promise<unknown>) {
  if (!moving++) window.addEventListener("beforeunload", guard);
  void work.finally(() => {
    if (!--moving) window.removeEventListener("beforeunload", guard);
  });
}

/** Mod-Z takes the delete back while its Undo is offered. In a field it undoes typing. */
function key(event: KeyboardEvent) {
  if (!pending || event.defaultPrevented || event.key.toLowerCase() !== "z" || event.shiftKey || event.altKey) return;
  if (pending.from?.plainKey ? !isSaid(said) : !(event.metaKey || event.ctrlKey)) return;
  if (isEditable(event.target)) return;
  event.preventDefault();
  undo();
}

function offer(message: string, tone?: "error") {
  said = { message, tone, undo, keys: pending?.from?.plainKey ? "Z" : undefined };
  offerStatus(said);
  // Before the page's own Z, whichever of the two began to listen first.
  window.addEventListener("keydown", key, true);
}

function withdraw() {
  clearTimeout(timer);
  said = null;
  offerStatus(null);
  window.removeEventListener("keydown", key, true);
}

/** The delete stands: its undo has run out, another took its place, or the writer went to another page. */
function finish() {
  const done = pending;
  if (!done) return;
  pending = null;
  withdraw();
  keep(null);
  void done.deleted.then((taken) => {
    for (const { id, note } of taken) if (note.images.length) void dropNoteImages(id, note.images);
  });
}

/** The lists to tell about a delete: those on the page, and last the one it was done from, which knows its rows. */
const listsOf = (gone: Gone) => [...[...screens].filter((screen) => screen !== gone.from), ...(gone.from ? [gone.from] : [])];
const showAgain = (gone: Gone, ids: string[]) => listsOf(gone).forEach((screen) => screen.show(ids));
const settle = (gone: Gone) => listsOf(gone).findLast((screen) => screen.settled)?.settled?.();

function runOut(gone: Gone) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (pending !== gone) return;
    finish();
    settle(gone);
  }, undoFor);
}

function undo() {
  const done = pending;
  if (!done) return;
  pending = null;
  withdraw();
  done.stop.now = true;
  const many = done.ids.length > 1;
  showStatus(many ? { message: "Putting them back…" } : null);
  aboutToMove();
  showAgain(done, done.ids);
  // The cursor goes to the first row that came back.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${done.ids[0]}"] a[data-row-link]`)?.focus()),
  );
  whileMoving(
    done.deleted.then(async (taken) => {
      if (!pending) keep({ path: done.path, message: "", taken, undoing: true });
      const left = await bringBack(taken);
      if (many) showStatus((now) => (now?.message === "Putting them back…" ? null : now));
      if (!left.length) {
        if (!pending) keep(null);
        // The page may have been read while they were gone.
        settle(done);
        return;
      }
      // What did not come back is kept, with its Undo, until it does.
      const ids = left.map((one) => one.id);
      for (const screen of listsOf(done)) screen.hide(ids);
      if (pending) return showStatus({ message: "That didn't come back. Try again.", tone: "error" });
      pending = { ...done, ids, deleted: Promise.resolve(left), stop: { now: false } };
      const message = notBack(ids.length, many);
      keep({ path: done.path, message, taken: left, undoing: true });
      offer(message, "error");
    }),
  );
}

function remove(from: Screen, items: Item[]) {
  if (!items.length) return;
  finish();
  const ids = items.map((item) => item.id);
  const stop = { now: false };
  const next: Gone = { ids, deleted: deleteAll(ids, stop), stop, path: window.location.pathname, from };
  pending = next;
  aboutToMove({ to: statusLine });
  from.hide(ids);
  offer(saidOf(items));
  whileMoving(next.deleted);
  void next.deleted.then((taken) => {
    const gone = new Set(taken.map((one) => one.id));
    const kept = ids.filter((id) => !gone.has(id));
    if (kept.length) showAgain(next, kept);
    if (pending !== next) return;
    next.ids = ids.filter((id) => gone.has(id));
    if (!taken.length) {
      pending = null;
      withdraw();
      showStatus({ message: "That didn't delete. Try again.", tone: "error" });
      return;
    }
    if (kept.length) offer(`${taken.length.toLocaleString("en-GB")} deleted. ${kept.length.toLocaleString("en-GB")} didn't delete.`, "error");
    keep({ path: next.path, message: `${taken.length === 1 && items.length === 1 ? saidOf(items) : `${taken.length.toLocaleString("en-GB")} deleted.`}`, taken });
    runOut(next);
  });
}

/**
 * Deleting notes from a list, one or many: they go from the list at once, the
 * bar says so and offers Undo for thirty seconds, and Mod-Z presses that Undo,
 * which puts back every one of them. The offer outlives the list being drawn
 * afresh and a reload of the page. Left alone, or on going to another page,
 * the delete stands and the notes' image files go. The list hides and shows
 * the rows itself, through `hide` and `show`.
 */
export function useDeleteUndo({ hide, show, settled, plainKey = false }: Screen) {
  const [screen] = useState<Screen>(() => ({ hide, show, settled, plainKey }));

  useEffect(() => {
    Object.assign(screen, { hide, show, settled, plainKey });
  });

  useEffect(() => {
    screens.add(screen);
    // Drawn afresh while a delete can be taken back: the page may have been read before the notes went.
    if (pending && pending.path === window.location.pathname) screen.hide(pending.ids);
    void revive();
    const stop = onScope(() => void revive());
    return () => {
      stop();
      screens.delete(screen);
      if (pending && pending.path !== window.location.pathname) finish();
      // Another page's bar does not say what was said on this one, but for a page that keeps its own words there.
      if (!screen.plainKey) showStatus(null);
    };
  }, [screen]);

  return (what: Item | Item[]) => remove(screen, Array.isArray(what) ? what : [what]);
}
