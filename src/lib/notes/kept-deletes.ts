// Deleting notes so that no reload can lose them. What each note holds is read
// and kept in this tab before its delete is sent, and stays kept until its undo
// has run out, or the server has it back. Both ways of deleting go through
// here: from a list (library/delete-undo.ts) and from a note's own page
// (notes/note-delete.tsx), which say what happened and offer the undo.
//
// A page that opens takes up what the one before it left. An undo that was
// pressed is finished; a delete is offered back. A delete that was sent and
// never answered may still land after that, so a note that is still there is
// watched for a while, and put back if it goes.
//
// What is kept is the writer's, under their scope, as in lib/kept-store.ts.
// Signing out lets the deletes stand and forgets them; an undo not finished
// stays, and is finished when that writer is next signed in here.

import { currentScope, onSignOut } from "@/lib/kept-store";

import { deleteNotes, dropNoteImages, notesHere, readNotes, restoreNotes, type DeletedNote } from "./actions";
import type { Thing } from "./kinds";
import type { NoteFields } from "./note-save";

export type Taken = { id: string; note: DeletedNote };

export type Kept = {
  key: string;
  scope: string | null;
  /** The page it was done on, and what its bar says. */
  path: string;
  message: string;
  taken: Taken[];
  /** When a delete with no answer yet was sent. */
  sent?: number;
  /** When its undo runs out. */
  until?: number;
  /** They are to come back, whatever cut it off. */
  undoing?: boolean;
  /** Deleted from its own page, with any words of it the server never got. */
  page?: { thing: Thing; words?: NoteFields };
};

// How many notes go in one request, and about how many letters of them come back in one: a request holds a million.
const perAsk = 20;
const lettersPerAsk = 400_000;
/** How long a delete with no answer may still take to land. */
const lands = 15_000;
/** An undo offered again after a reload is there for at least this long. */
const leastLeft = 5000;

const prefix = "hone:deleted:";
const deletes = new Map<string, Kept>();
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Notes on their way out or back, or that this tab had no room to keep: the page asks before it closes on them.
let moving = 0;
let unkept = false;
let guarded = false;
function guard(event: BeforeUnloadEvent) {
  event.preventDefault();
}
function mind() {
  const needed = moving > 0 || unkept;
  if (needed === guarded) return;
  guarded = needed;
  if (needed) window.addEventListener("beforeunload", guard);
  else window.removeEventListener("beforeunload", guard);
}
function whileMoving<T>(work: Promise<T>): Promise<T> {
  moving += 1;
  mind();
  const settled = () => {
    moving -= 1;
    mind();
  };
  void work.then(settled, settled);
  return work;
}

function write(scope: string | null) {
  if (!scope) return;
  const all = [...deletes.values()].filter((one) => one.scope === scope && one.taken.length);
  try {
    if (all.length) window.sessionStorage.setItem(prefix + scope, JSON.stringify(all));
    else window.sessionStorage.removeItem(prefix + scope);
    unkept = false;
  } catch {
    unkept = all.length > 0;
  }
  mind();
}

/** Keeps a delete as it is now, unless it has been let go. */
export function keep(one: Kept) {
  if (deletes.get(one.key) === one) write(one.scope);
}

function add(one: Omit<Kept, "key" | "scope">): Kept {
  const next = { ...one, key: crypto.randomUUID(), scope: currentScope() };
  deletes.set(next.key, next);
  write(next.scope);
  return next;
}

/** Lets a delete go: nothing of it is to come back. */
export function drop(one: Kept) {
  if (deletes.delete(one.key)) write(one.scope);
}

/** The delete stands: its undo has run out, or the writer has gone on. */
export function stand(one: Kept) {
  drop(one);
  for (const { id, note } of one.taken) if (note.images.length) void dropNoteImages(id, note.images);
}

/** Which of them the server has, or null when it cannot be asked. */
async function present(taken: Taken[]): Promise<Set<string> | null> {
  const here = new Set<string>();
  try {
    for (let at = 0; at < taken.length; at += 100) for (const id of await notesHere(taken.slice(at, at + 100).map((one) => one.id))) here.add(id);
  } catch {
    return null;
  }
  return here;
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

/** Puts notes back until all are there or no more will come. One that an undo cut off by a reload is still putting back counts as back. */
async function bringBack(taken: Taken[]): Promise<Taken[]> {
  let left = taken;
  while (left.length) {
    const before = left.length;
    left = await restoreAll(left);
    const here = left.length ? await present(left) : null;
    if (here) left = left.filter(({ id }) => !here.has(id));
    if (left.length === before) break;
  }
  return left;
}

/** Finishes an undo, and hands back what did not come, still kept. */
export async function comeBack(one: Kept): Promise<Taken[]> {
  one.taken = await whileMoving(bringBack(one.taken));
  if (one.taken.length) keep(one);
  else drop(one);
  return one.taken;
}

const returned = new Set<() => void>();
/** Tells when notes have come back behind the page, which was read without them. */
export function onReturned(listener: () => void): () => void {
  returned.add(listener);
  return () => returned.delete(listener);
}

/**
 * Sees to it that notes the page shows are there: one whose delete lands late,
 * or whose undo did not get through, is put back.
 */
export async function watch(one: Kept) {
  for (let wait = 700; ; wait = Math.min(wait * 2, 30_000)) {
    await pause(wait);
    const here = await present(one.taken);
    if (deletes.get(one.key) !== one) return;
    if (!here) continue;
    const gone = one.taken.filter(({ id }) => !here.has(id));
    const left = gone.length ? await whileMoving(bringBack(gone)) : [];
    if (left.length < gone.length) for (const listener of returned) listener();
    const late = one.sent !== undefined && Date.now() < one.sent + lands;
    one.taken = one.taken.filter(({ id }) => left.some((still) => still.id === id) || (late && here.has(id)));
    if (!one.taken.length) return drop(one);
    keep(one);
  }
}

function watchOver(taken: Taken[], sent: number) {
  void watch(add({ path: window.location.pathname, message: "", taken, sent, undoing: true }));
}

/** A delete under way. `deleted` is what went, once each is known. */
export type Deleting = { kept: Kept; stop: { now: boolean }; deleted: Promise<Taken[]> };

/**
 * Deletes notes one after another, keeping each before it goes. Those that
 * would not go are left out of what comes back; one with no answer is taken to
 * have stayed, and put back if it had not.
 */
export function deleteKept(ids: string[], what: Pick<Kept, "message" | "page">, ready: Promise<unknown> = Promise.resolve()): Deleting {
  const kept = add({ ...what, path: window.location.pathname, taken: [] });
  const stop = { now: false };
  async function run() {
    await ready;
    const taken: Taken[] = [];
    for (let at = 0; at < ids.length && !stop.now; at += perAsk) {
      const ask = ids.slice(at, at + perAsk);
      const read = await readNotes(ask).catch(() => []);
      if (stop.now || !read.length) break;
      const sent = Date.now();
      // They are there now, so nothing kept of them from before is wanted.
      for (const other of deletes.values()) if (other !== kept) other.taken = other.taken.filter(({ id }) => !read.some((one) => one.id === id));
      kept.taken = [...taken, ...read];
      kept.sent = sent;
      write(kept.scope);
      const result = await deleteNotes(read.map((one) => one.id)).catch(() => null);
      // A page that is closing loses its answers too: the next one is to find this delete as it was sent.
      if (!result) await pause(500);
      const went = result?.deleted ?? [];
      taken.push(...went);
      const open = read.filter(({ id }) => !went.some((one) => one.id === id));
      kept.taken = [...taken];
      kept.sent = undefined;
      if (open.length) watchOver(open, sent);
      keep(kept);
      if (open.length || read.length < ask.length) break;
    }
    if (!taken.length) drop(kept);
    return taken;
  }
  return { kept, stop, deleted: whileMoving(run()) };
}

const takenUp = new Set<string>();
/** What the page before this one left, once for each writer. */
export function takeUp(): Kept[] {
  const scope = currentScope();
  if (!scope || takenUp.has(scope)) return [];
  takenUp.add(scope);
  let found: unknown;
  try {
    found = JSON.parse(window.sessionStorage.getItem(prefix + scope) ?? "null");
  } catch {
    // Nothing that can be read.
  }
  if (!Array.isArray(found)) return [];
  const all = (found as Kept[]).filter((one) => !deletes.has(one.key));
  for (const one of all) deletes.set(one.key, one);
  return all;
}

/**
 * Settles a delete the page before this one left. The server is asked first
 * which of the notes are gone, and one it has is never hidden or spoken of.
 * An undo that was under way is finished. Hands back the notes to offer.
 */
export async function settleLeft(one: Kept): Promise<Taken[]> {
  let here = await present(one.taken);
  // A delete cut off a moment ago is likely to land now, if it does.
  for (let more = 3; one.sent && !one.undoing && here?.size && more > 0; more--) {
    await pause(700);
    here = await present(one.taken);
  }
  if (here) {
    const there = one.taken.filter(({ id }) => here.has(id));
    if (one.sent && there.length && Date.now() < one.sent + lands) watchOver(there, one.sent);
    one.taken = one.taken.filter(({ id }) => !here.has(id));
    one.sent = undefined;
  }
  if (!one.taken.length) {
    drop(one);
    return [];
  }
  keep(one);
  return one.undoing ? comeBack(one) : one.taken;
}

/** How long is left of an undo, for one offered again. */
export const timeLeft = (one: Kept, whole: number) => Math.max(leastLeft, one.until === undefined ? whole : Math.min(whole, one.until - Date.now()));

onSignOut(() => {
  for (const one of deletes.values()) if (!one.undoing) one.taken = [];
  for (const scope of new Set([...deletes.values()].map((one) => one.scope))) write(scope);
  deletes.clear();
  takenUp.clear();
});
