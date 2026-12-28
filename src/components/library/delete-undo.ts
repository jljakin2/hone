"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { isEditable } from "@/components/inbox/editable";
import { isSaid, offerStatus, showStatus, type Status } from "@/components/shell/bar-status";
import { onScope } from "@/lib/kept-store";
import { aboutToMove, statusLine } from "@/lib/motion";
import { comeBack, deleteKept, drop, keep, type Deleting, type Kept, onReturned, settleLeft, stand, takeUp, timeLeft, watch } from "@/lib/notes/kept-deletes";

/** How long the undo of a delete stays offered: long enough to do something else first and then miss the notes. */
const undoFor = 30_000;

type Item = { id: string; kind: string };

/** What one delete took: the notes gone, once each is known, and what is kept of them. */
type Gone = Deleting & {
  ids: string[];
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
/** The page's own way of reading itself again, for a delete whose list may have gone with its last row. */
let refresh: (() => void) | null = null;
function readAgain() {
  if (refresh) return refresh();
  for (const screen of screens) screen.settled?.();
}

/** Offers a delete the page before this one left, or finishes its undo. */
async function revive(one: Kept) {
  const all = one.taken.length;
  const left = await settleLeft(one);
  // The page may have been read before the last of them came back.
  if (left.length < all) readAgain();
  if (!left.length) return;
  // Another delete was done meanwhile, or the writer has gone on: an undo still goes on behind the page, and a delete stands.
  if (pending || one.path !== window.location.pathname) return one.undoing ? watch(one) : stand(one);
  pending = { ids: left.map(({ id }) => id), kept: one, stop: { now: false }, deleted: Promise.resolve(left), from: null };
  for (const screen of screens) screen.hide(pending.ids);
  if (one.undoing) one.message = notBack(left.length, all > 1);
  else if (left.length < all) one.message = `${left.length.toLocaleString("en-GB")} deleted.`;
  offer(one.message, one.undoing ? "error" : undefined);
  runOut(pending, timeLeft(one, undoFor));
}

// Those deleted from their own page say so in a toast (notes/note-delete.tsx).
let offerPage: ((one: Kept) => void) | null = null;
const fromPages: Kept[] = [];
function reviveAll() {
  for (const one of takeUp()) {
    if (one.page) fromPages.push(one);
    else void revive(one);
  }
  // A list on the page looks before the frame round it does.
  if (offerPage) for (const one of fromPages.splice(0)) offerPage(one);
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
  // One asked back that has not come yet goes on being asked for.
  if (done.kept.undoing) return void watch(done.kept);
  drop(done.kept);
  void done.deleted.then(() => stand(done.kept));
}

/** The lists to tell about a delete: those on the page, and last the one it was done from, which knows its rows. */
const listsOf = (gone: Gone) => [...[...screens].filter((screen) => screen !== gone.from), ...(gone.from ? [gone.from] : [])];
const showAgain = (gone: Gone, ids: string[]) => listsOf(gone).forEach((screen) => screen.show(ids));
const settle = (gone: Gone) => (gone.from ? listsOf(gone).findLast((screen) => screen.settled)?.settled?.() : readAgain());

function runOut(gone: Gone, after = undoFor) {
  gone.kept.until = Date.now() + after;
  keep(gone.kept);
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (pending !== gone) return;
    finish();
    settle(gone);
  }, after);
}

function undo() {
  const done = pending;
  if (!done) return;
  pending = null;
  withdraw();
  done.stop.now = true;
  // Kept as asked back before anything else, so a reload from here on finishes it.
  done.kept.undoing = true;
  keep(done.kept);
  const many = done.ids.length > 1;
  showStatus(many ? { message: "Putting them back…" } : null);
  aboutToMove();
  showAgain(done, done.ids);
  // The cursor goes to the first row that came back.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${done.ids[0]}"] a[data-row-link]`)?.focus()),
  );
  void done.deleted.then(async (taken) => {
    const left = taken.length ? await comeBack(done.kept) : [];
    if (many) showStatus((now) => (now?.message === "Putting them back…" ? null : now));
    // The page may have been read while they were gone.
    if (!left.length) return settle(done);
    const ids = left.map((one) => one.id);
    for (const screen of listsOf(done)) screen.hide(ids);
    if (pending) {
      void watch(done.kept);
      return showStatus({ message: "That didn't come back. Try again.", tone: "error" });
    }
    // What did not come back is kept, with its Undo, until it does.
    pending = { ...done, ids, deleted: Promise.resolve(left), stop: { now: false } };
    done.kept.message = notBack(ids.length, many);
    keep(done.kept);
    offer(done.kept.message, "error");
  });
}

function remove(from: Screen, items: Item[]) {
  if (!items.length) return;
  finish();
  const ids = items.map((item) => item.id);
  const next: Gone = { ...deleteKept(ids, { message: saidOf(items) }), ids, from };
  pending = next;
  aboutToMove({ to: statusLine });
  from.hide(ids);
  offer(saidOf(items));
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
    if (kept.length) next.kept.message = `${taken.length.toLocaleString("en-GB")} deleted.`;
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
    if (pending && pending.kept.path === window.location.pathname) screen.hide(pending.ids);
    reviveAll();
    const stop = onScope(reviveAll);
    return () => {
      stop();
      screens.delete(screen);
      if (pending && pending.kept.path !== window.location.pathname) finish();
      // Another page's bar does not say what was said on this one, but for a page that keeps its own words there.
      if (!screen.plainKey) showStatus(null);
    };
  }, [screen]);

  return (what: Item | Item[]) => remove(screen, Array.isArray(what) ? what : [what]);
}

/**
 * In the app's frame, on every page: takes up what a reload cut off, whether or
 * not the page still has a list, and hands those deleted from their own page
 * to `toast`.
 */
export function useKeptDeletes(toast: (one: Kept) => void) {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    refresh = () => router.refresh();
    offerPage = toast;
    reviveAll();
    const stops = [onScope(reviveAll), onReturned(readAgain)];
    return () => {
      for (const stop of stops) stop();
      refresh = offerPage = null;
    };
  }, [router, toast]);
  useEffect(() => {
    if (pending && pending.kept.path !== window.location.pathname) finish();
  }, [path]);
}
