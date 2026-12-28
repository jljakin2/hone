// Saving from the page without a save step. Each thing's saves run one after
// another, and a save that a newer one has overtaken is skipped. Until a save
// lands, what was typed is also kept in this browser, so a reload or a lost
// connection loses nothing. A save that fails is tried again on its own,
// later and later; one the server refuses for good stops and says why.
//
// A store that knows how to mark its words (`tokenOf`) also sends, with every
// save, the copies of the server's words this device has seen. If the server's
// copy is none of them, it changed somewhere else while these words waited
// here: the server's copy stands, and this device's words are set aside, still
// kept here, for the writer to put back or let go. Neither is overwritten.
//
// What is kept belongs to the writer and workspace signed in, its scope: only
// their words are put back and sent. Signing out stops every save still
// waiting and deletes nothing: words not sent yet stay on this device under
// their writer, and go the next time that writer signs in here.
//
// Each open page keeps under a key of its own, so two tabs on the same thing
// never write over each other's unsent words, and a save landing in one tab
// never deletes what another has not sent. A page finds words left by a page
// that is gone (a reload, a closed tab, an earlier visit), shows and sends
// them, and deletes them only once the server has those very words.
//
// A page can be drawn from what the server read just before a save landed: the
// words kept here go as the app opens, while the page is still on its way. So
// the last words to land are remembered for a moment, across a reload too, and
// a page that arrives with a copy from before them shows them, not its own.
//
// The inbox's captures (capture-store.ts) and filed notes (note-store.ts) each
// have a store of their own, sharing the scope, as do an atomic essay's claim,
// ideas, brain dump and paragraphs (components/pieces/piece-store.ts).

import { addSaveSource, saveChanged } from "@/lib/save-state";
import { changedElsewhere } from "@/lib/token";

/** The signed-in writer and workspace, as `user:workspace`, while the app around the page is there. */
let current: string | null = null;
/**
 * Whose words these are: the last scope opened, until signing out or someone
 * else signing in. The app around the page can go for a moment, as it
 * reloads, and saves wait for it rather than being lost.
 */
let owner: string | null = null;

/** First try again after this long, doubling each time up to the most. */
export const retryAfter = { first: 2000, most: 30_000 };

export type SaveResult<T = unknown> = {
  error?: string;
  refused?: true;
  /** The mark of the words the server now holds, when it took them. */
  token?: string;
  /** With `refused`: the server's copy changed somewhere else. It comes back as `current`. */
  conflict?: true;
  current?: T;
};

/** Said when the server's copy changed somewhere else while words waited on this device. */
export const changedSomewhereElse = "This changed somewhere else while your words waited on this device.";

const stores = new Set<{ clear: () => void; opened: () => void }>();
const scopeListeners = new Set<() => void>();

/**
 * The scope of a writer whose workspace the page could not read, as when the
 * server is not answering: their words are still kept and sent under it, and
 * taken up under their real scope the next time it opens.
 */
export function waitingScope(writer: string): string {
  return `${writer}:waiting`;
}

/** Keeps and saves for this writer and workspace from now on. */
export function openScope(scope: string) {
  current = owner = scope;
  for (const store of stores) store.opened();
  for (const listener of scopeListeners) listener();
}

/** Tells when the writer and workspace signed in are known, or change. */
export function onScope(listener: () => void): () => void {
  scopeListeners.add(listener);
  return () => scopeListeners.delete(listener);
}

/** Tells when the writer signs out, as the stores here are told. */
export function onSignOut(listener: () => void) {
  stores.add({ clear: listener, opened: () => undefined });
}

/** The scope the app around the page has open now, if it is there. */
export function openedScope(): string | null {
  return current;
}

/** The writer a scope belongs to, whom the server checks is still the one signed in. */
export function writerOf(scope: string): string {
  return scope.split(":")[0];
}

/** The writer and workspace whose words are kept and saved now, if anyone's. */
export function currentScope(): string | null {
  return owner;
}

/** Stops keeping and saving for this scope, if it is still the one open. */
export function closeScope(scope: string) {
  if (current === scope) current = null;
}

/**
 * On signing out: every store stops every save still waiting. Nothing kept is
 * deleted: unsent words stay on this device under their writer.
 */
export function clearScopes() {
  current = owner = null;
  for (const store of stores) store.clear();
}

/**
 * How many things on this device the server does not have yet for the writer
 * signed in, whichever tab holds them: what signing out asks about.
 */
export function unsentOnDevice(): number {
  const store = storage();
  if (!store || !owner) return 0;
  const things = new Set<string>();
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key?.startsWith("hone:") || key.startsWith("hone:refused:") || key.startsWith("hone:aside:")) continue;
    if (key.includes(`:${writerOf(owner)}:`)) things.add(key.split("~")[0]);
  }
  return things.size;
}

// This page, among the pages open on this device: what it keeps, it keeps under its own key.
export const page = Math.random().toString(36).slice(2, 10);

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The server's answer when another writer signed in before a save arrived.
 * True only for now: it is not kept in the browser, so the words go again once
 * their writer is back.
 */
export const someoneElseSignedIn = "Someone else is signed in now, so this was not kept.";

type StoreOptions<T> = {
  /** Where this store's words sit in localStorage, such as `hone:capture:`. */
  prefix: string;
  /** Sends one value to the server for the writer named. */
  send: (writer: string, id: string, value: T) => Promise<SaveResult<T>>;
  /** Whether something read back from the browser is a value of this store. */
  isValue: (value: unknown) => value is T;
  /**
   * A mark of a value's words (lib/token.ts), the same as the server makes
   * for the same words. With it, a save says which copies of the server's
   * words this device has seen, in the value's `bases`.
   */
  tokenOf?: (value: T) => string;
  /** The page where the writer sees this thing. */
  where?: (id: string, value: T | undefined) => string | undefined;
};

// How many copies that may have reached the server are remembered for one thing.
const maybeMost = 6;
// How many of the copies the server held before the last words to land are remembered for one thing.
const olderMost = 30;
/**
 * How long words that landed stand in for an older copy a page arrives with:
 * longer than a page takes to load. After it such a copy is taken as it is,
 * and typing on it is refused as a change made somewhere else, not saved over.
 */
export const landedFor = 30_000;

export function keptStore<T extends object>({ prefix, send, isValue, tokenOf, where }: StoreOptions<T>) {
  const queues = new Map<string, Promise<SaveResult<T>>>();
  // What was last asked to be saved, as JSON, to tell an overtaken save.
  const wanted = new Map<string, string>();
  const retries = new Map<string, { timer: ReturnType<typeof setTimeout>; tries: number; again: () => void }>();
  // Saves the server refused for good, and why. Each is also marked in the
  // browser, apart from the words, so a later visit neither sends them again
  // nor hides why they were not kept.
  const refusals = new Map<string, string>();
  const refusedPrefix = prefix.replace(/^hone:/, "hone:refused:");
  const refusedKey = (scope: string, id: string) => `${refusedPrefix}${scope}:${id}`;
  const asidePrefix = prefix.replace(/^hone:/, "hone:aside:");
  const asideKey = (scope: string, id: string) => `${asidePrefix}${scope}:${id}`;
  const listeners = new Set<() => void>();
  // Changes typed and not yet answered by the server, for what the app says about saving.
  const pending = new Set<string>();
  // Unsaved words this browser could not keep a copy of: leaving would lose them.
  const unkept = new Set<string>();
  // The server's words as this device last saw them, by their mark.
  const known = new Map<string, string>();
  // Marks of words sent that got no answer: the server may hold any of them.
  const maybe = new Map<string, string[]>();
  // Words set aside because the server's copy changed somewhere else. Kept in the browser, apart.
  const asides = new Map<string, T[]>();
  const conflictListeners = new Map<string, Set<(current: T | undefined) => void>>();
  // Words another page left on this device that this page has taken up, and where they sit.
  const taken = new Map<string, { key: string; json: string }>();
  // The last words the server took from this tab, its mark of them, and the marks of the copies it held before.
  type Landed = { value: T; token: string; older: string[]; at: number };
  const landed = new Map<string, Landed>();
  const landedPrefix = prefix.replace(/^hone:/, "hone:landed:");
  let openedFor: string | null = null;
  const ownKey = (scope: string, id: string) => `${prefix}${scope}:${id}~${page}`;

  /** Tries now every save that is waiting to be tried again. */
  function retryNow() {
    for (const { timer, again } of [...retries.values()]) {
      clearTimeout(timer);
      again();
    }
  }

  function notify(landed = false) {
    for (const listener of listeners) listener();
    saveChanged(landed);
  }

  addSaveSource(() => ({
    sending: [...pending].filter((id) => !retries.has(id)).length,
    waiting: retries.size,
    unkept: unkept.size,
    refused: [...refusals.keys()].map((id) => ({ href: where?.(id, read(id)) })),
    aside: [...asides].map(([id, values]) => ({ href: where?.(id, values[0]) })),
    drafts: 0,
  }), retryNow);

  function clear() {
    for (const { timer } of retries.values()) clearTimeout(timer);
    retries.clear();
    refusals.clear();
    wanted.clear();
    // A save still on its way belongs to the writer who left: the next one's saves do not wait behind it.
    queues.clear();
    pending.clear();
    unkept.clear();
    known.clear();
    maybe.clear();
    asides.clear();
    taken.clear();
    landed.clear();
    dropLanded();
    openedFor = null;
    notify();
  }

  /** On a writer and workspace being known: what this browser holds for them that still needs them. */
  function opened() {
    if (openedFor === owner) return;
    openedFor = owner;
    refusals.clear();
    asides.clear();
    known.clear();
    maybe.clear();
    taken.clear();
    landed.clear();
    const store = storage();
    if (store && owner) {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
      for (const key of keys) {
        if (key?.startsWith(`${asidePrefix}${owner}:`)) {
          const values = readAside(key);
          if (values.length) asides.set(key.slice(`${asidePrefix}${owner}:`.length), values);
        } else if (key?.startsWith(`${refusedPrefix}${owner}:`)) {
          const reason = store.getItem(key);
          if (reason) refusals.set(key.slice(`${refusedPrefix}${owner}:`.length), reason);
        }
      }
    }
    notify();
  }
  stores.add({ clear, opened });

  // The connection is back: what was waiting goes now rather than at its next try.
  if (typeof window !== "undefined") window.addEventListener("online", retryNow);

  /** The copies of the server's words a kept value says this device has seen. */
  const basesOf = (value: T | undefined): string[] | undefined => {
    const bases: unknown = value && "bases" in value ? value.bases : undefined;
    return Array.isArray(bases) ? bases.filter((one): one is string => typeof one === "string") : undefined;
  };

  /** A value's words, without what this device knows of the server's copy. */
  const plain = (value: T) => JSON.stringify({ ...value, bases: undefined });

  function readAside(key: string): T[] {
    try {
      const values: unknown = JSON.parse(storage()?.getItem(key) ?? "[]");
      return Array.isArray(values) ? values.filter(isValue) : [];
    } catch {
      return [];
    }
  }

  function writeAside(id: string, values: T[], scope = owner) {
    if (values.length) asides.set(id, values);
    else asides.delete(id);
    if (!scope) return;
    try {
      if (values.length) storage()?.setItem(asideKey(scope, id), JSON.stringify(values));
      else storage()?.removeItem(asideKey(scope, id));
    } catch {
      // Storage full or refused: the words still show on this page.
    }
  }

  /** Takes this store's landed words out of the tab's own storage, which holds the last thing's only. */
  function dropLanded() {
    try {
      const store = window.sessionStorage;
      for (const key of Array.from({ length: store.length }, (_, i) => store.key(i))) if (key?.startsWith(landedPrefix)) store.removeItem(key);
    } catch {
      // Storage refused: there is nothing in it.
    }
  }

  function setLanded(id: string, value: T, token: string, seen: string[], scope: string) {
    const older = [...new Set([...(landedOf(id)?.older ?? []), ...seen])].filter((one) => one !== token).slice(-olderMost);
    const next = { value: { ...value, bases: undefined }, token, older, at: Date.now() };
    landed.set(id, next);
    dropLanded();
    try {
      window.sessionStorage.setItem(`${landedPrefix}${scope}:${id}`, JSON.stringify(next));
    } catch {
      // Storage full or refused: this page still remembers them.
    }
  }

  /** The last words to land for this thing, from this page or the one this tab showed before a reload. */
  function landedOf(id: string): Landed | undefined {
    const here = landed.get(id);
    if (here || !owner) return here;
    try {
      const found: unknown = JSON.parse(window.sessionStorage.getItem(`${landedPrefix}${owner}:${id}`) ?? "null");
      if (!found || typeof found !== "object" || !("value" in found && "token" in found && "older" in found && "at" in found)) return undefined;
      const { value, token, older, at } = found;
      if (!isValue(value) || typeof token !== "string" || typeof at !== "number" || !Array.isArray(older)) return undefined;
      return { value, token, at, older: older.filter((one): one is string => typeof one === "string") };
    } catch {
      return undefined;
    }
  }

  function valueAt(key: string): T | undefined {
    try {
      const value: unknown = JSON.parse(storage()?.getItem(key) ?? "null");
      return isValue(value) ? value : undefined;
    } catch {
      return undefined;
    }
  }

  /** The thing a key holds words for, whichever page wrote it. A key from before pages kept apart has no page. */
  const idOf = (rest: string) => (rest.includes("~") ? rest.slice(0, rest.lastIndexOf("~")) : rest);

  /** Words another page left for this thing, taken up by this page from now on. */
  function takeUp(id: string, scope: string): T | undefined {
    const store = storage();
    if (!store) return undefined;
    // Under this scope, or kept for this writer while their workspace could not be read.
    const exact = [scope, waitingScope(writerOf(scope))].map((one) => `${prefix}${one}:${id}`);
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const key of keys) {
      if (!key || key === ownKey(scope, id) || !exact.some((one) => key === one || key.startsWith(`${one}~`))) continue;
      const value = valueAt(key);
      if (!value) continue;
      taken.set(id, { key, json: store.getItem(key) ?? "" });
      return value;
    }
    return undefined;
  }

  /** The words this page keeps for one thing: its own, or those it took up from a page that is gone. */
  function read(id: string, scope = owner): T | undefined {
    if (!scope) return undefined;
    const from = taken.get(id);
    return valueAt(ownKey(scope, id)) ?? (from && scope === owner ? valueAt(from.key) : undefined);
  }

  /** Lets go of words taken up from another page, unless that page has written more since. */
  function release(id: string) {
    const from = taken.get(id);
    taken.delete(id);
    if (from && storage()?.getItem(from.key) === from.json) storage()?.removeItem(from.key);
  }

  /** The value with the copies of the server's words this device has seen, once it has seen any. */
  function based(id: string, value: T): T {
    if (!tokenOf) return value;
    const seen = known.get(id);
    // Sent from another page than the one that shows it, the words carry what was seen when they were kept.
    const from = seen !== undefined ? [seen] : basesOf(value);
    if (!from) return value;
    return { ...value, bases: [...new Set([...from, ...(maybe.get(id) ?? [])])] };
  }

  /** Writes again what is kept, after what this device knows of the server's copy changed. */
  function rebase(id: string, scope: string) {
    if (scope !== owner) return;
    const value = read(id, scope);
    if (value) write(id, based(id, value), scope);
  }

  function write(id: string, value: T, scope: string): boolean {
    try {
      const store = storage();
      if (!store) return false;
      store.setItem(ownKey(scope, id), JSON.stringify(value));
      // The words taken up were on the page when these were typed: these replace them.
      if (scope === owner) release(id);
      return true;
    } catch {
      // Storage full or refused.
      return false;
    }
  }

  /** Sets this device's words aside: the server's copy changed somewhere else and stands. */
  function setAside(id: string, value: T, scope: string, currentValue: T | undefined) {
    const words = { ...value, bases: undefined };
    const same = (one: T) => tokenOf?.(one) === tokenOf?.(value);
    const held = asides.get(id) ?? [];
    if (!held.some(same)) writeAside(id, [...held, words], scope);
    forget(id, scope);
    wanted.delete(id);
    pending.delete(id);
    unkept.delete(id);
    maybe.delete(id);
    const retry = retries.get(id);
    if (retry) clearTimeout(retry.timer);
    retries.delete(id);
    if (currentValue !== undefined && tokenOf) known.set(id, tokenOf(currentValue));
    for (const listener of conflictListeners.get(id) ?? []) listener(currentValue);
    notify();
  }

  function retryLater(id: string, value: T, scope: string) {
    const tries = (retries.get(id)?.tries ?? 0) + 1;
    clearTimeout(retries.get(id)?.timer);
    const wait = Math.min(retryAfter.most, retryAfter.first * 2 ** (tries - 1));
    const again = () => {
      if (wanted.get(id) === JSON.stringify(value) && owner === scope) void save(id, value);
    };
    const timer = setTimeout(again, wait);
    const wasFailing = retries.has(id);
    retries.set(id, { timer, tries, again });
    if (!wasFailing) notify();
  }

  function saved(id: string, scope = owner, landed = false) {
    const retry = retries.get(id);
    const refused = refusals.delete(id);
    const waited = pending.delete(id);
    const loose = unkept.delete(id);
    if (scope) storage()?.removeItem(refusedKey(scope, id));
    if (retry) {
      clearTimeout(retry.timer);
      retries.delete(id);
    }
    if (retry || refused || waited || loose || landed) notify(landed);
  }

  function refuse(id: string, reason: string, scope: string) {
    // Refused words stay unkept if this browser could not hold them: leaving still asks first.
    const loose = unkept.has(id);
    saved(id, scope);
    if (loose) unkept.add(id);
    refusals.set(id, reason);
    try {
      if (reason !== someoneElseSignedIn) storage()?.setItem(refusedKey(scope, id), reason);
    } catch {
      // Storage full or refused: the reason still shows on this page.
    }
    notify();
  }

  /**
   * Keeps these words in this browser until the server has them: true if they
   * are kept. If they could not be (storage full or refused), the save to the
   * server still runs, and leaving the page asks first until it lands.
   */
  function keep(id: string, value: T): boolean {
    if (!owner) return false;
    const kept = write(id, based(id, value), owner);
    const changed = !pending.has(id) || unkept.has(id) === kept;
    pending.add(id);
    if (kept) unkept.delete(id);
    else unkept.add(id);
    if (changed) notify();
    return kept;
  }

  function forget(id: string, scope = owner) {
    if (scope) storage()?.removeItem(ownKey(scope, id));
    if (scope === owner) release(id);
  }

  /** What the signed-in writer typed in this browser that may not have reached the server. */
  function kept(): { id: string; value: T }[] {
    const store = storage();
    if (!store || !current) return [];
    const mine = [current, waitingScope(writerOf(current))].map((one) => `${prefix}${one}:`);
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    const ids = new Set(
      keys.flatMap((key) => mine.flatMap((one) => (key?.startsWith(one) ? [idOf(key.slice(one.length))] : []))),
    );
    const found: { id: string; value: T }[] = [];
    for (const id of ids) {
      const value = read(id, current) ?? takeUp(id, current);
      if (value) found.push({ id, value });
    }
    return found;
  }

  function save(id: string, value: T): Promise<SaveResult<T>> {
    const scope = owner;
    if (!scope) return Promise.resolve({ error: "Not signed in." });
    const asked = JSON.stringify(value);
    wanted.set(id, asked);
    // What is kept as this save is asked for: anything kept after it was typed since.
    const keptThen = read(id, scope);
    if (!pending.has(id)) {
      pending.add(id);
      notify();
    }
    // Overtaken by a newer save, or by signing out or another writer signing in.
    const stale = () => wanted.get(id) !== asked || owner !== scope;
    let sent = false;
    // The copies the server may have held as these words went.
    let before: string[] = [];
    const run = (queues.get(id) ?? Promise.resolve())
      .then(async (): Promise<SaveResult<T>> => {
        if (stale()) return {};
        // The app around the page is away for a moment: wait for it.
        if (current !== scope) return { error: "Not saved yet." };
        sent = true;
        if (tokenOf) {
          // From here the server may hold these words, whether or not its answer ever arrives:
          // the page can be closed first. What is kept says so before they go.
          maybe.set(id, [...new Set([...(maybe.get(id) ?? []), tokenOf(value)])].slice(-maybeMost));
          rebase(id, scope);
        }
        const going = based(id, value);
        before = basesOf(going) ?? [];
        return send(writerOf(scope), id, going);
      })
      .catch((): SaveResult<T> => ({ error: "Not saved yet." }))
      .then((result) => {
        if (sent && tokenOf && owner === scope) {
          if (!result.error) {
            // The server holds these words now, whatever was typed since.
            const token = result.token ?? tokenOf(value);
            setLanded(id, value, token, before, scope);
            known.set(id, token);
            maybe.delete(id);
            if (stale()) rebase(id, scope);
          } else if (result.refused) {
            // Refused: the server does not hold them.
            const mark = tokenOf(value);
            maybe.set(id, (maybe.get(id) ?? []).filter((one) => one !== mark));
            rebase(id, scope);
          }
        }
        if (result.error && result.refused && result.conflict && owner === scope) {
          // The newest words typed here are the ones set aside, not an older save's.
          setAside(id, read(id, scope) ?? value, scope, isValue(result.current) ? result.current : undefined);
          return result;
        }
        if (stale()) return result;
        if (result.error && result.refused) refuse(id, result.error, scope);
        else if (result.error) retryLater(id, value, scope);
        else {
          const newer = read(id, scope);
          if (newer && plain(newer) !== plain(value) && (!keptThen || plain(newer) !== plain(keptThen))) {
            // Typed since and not sent yet: those words stay kept, and are still on their way.
            rebase(id, scope);
            saved(id, scope, true);
            pending.add(id);
          } else {
            forget(id, scope);
            saved(id, scope, true);
          }
        }
        return result;
      });
    queues.set(id, run);
    return run;
  }

  /**
   * Called by the page that shows a thing, with the server's words as it
   * loaded them. Answers with the words this browser kept for it, to show and
   * send, unless the server's copy changed somewhere else meanwhile: then they
   * are set aside, and the page shows the server's. If the page was read
   * before this device's last words landed, those are the ones to show, and
   * `landed` says there is nothing to send.
   */
  function open(id: string, loaded: T): { kept?: T; landed?: true; aside: T[] } {
    const value = read(id) ?? (owner ? takeUp(id, owner) : undefined);
    // A save from this page's own earlier visit is still running, or was refused: what it knows is newer than the page.
    const running = wanted.has(id) && (pending.has(id) || refusals.has(id));
    if (!running && tokenOf) {
      const last = landedOf(id);
      const shown = tokenOf(loaded);
      const old = last !== undefined && last.older.includes(shown) && Date.now() - last.at < landedFor;
      // The server's own copy, where the page came with an older one or already shows the words that landed.
      const mark = last && (old || shown === tokenOf(last.value)) ? last.token : shown;
      const bases = basesOf(value);
      if (value && bases && owner && !refusals.has(id) && changedElsewhere(mark, tokenOf(value), bases)) {
        known.set(id, mark);
        setAside(id, value, owner, undefined);
        return { aside: asides.get(id) ?? [] };
      }
      // What the page loaded is the newest copy seen. An earlier visit's save may still have landed since.
      known.set(id, mark);
      const others = bases?.filter((one) => one !== mark) ?? [];
      if (others.length) maybe.set(id, others);
      else maybe.delete(id);
      if (!value && last && old) return { kept: last.value, landed: true, aside: asides.get(id) ?? [] };
    }
    return { kept: value, aside: asides.get(id) ?? [] };
  }

  return {
    keep,
    forget,
    kept,
    save,
    open,
    /** Words set aside for this thing because the server's copy changed somewhere else. */
    asideOf(id: string): T[] {
      return asides.get(id) ?? [];
    },
    /** Lets go of words set aside: the writer put them back, or does not want them. */
    dropAside(id: string, value: T) {
      writeAside(id, (asides.get(id) ?? []).filter((one) => one !== value));
      notify();
    },
    /** Tells the page showing this thing that its words were set aside, with the server's copy when it sent one. */
    onAside(id: string, listener: (current: T | undefined) => void): () => void {
      const set = conflictListeners.get(id) ?? new Set();
      conflictListeners.set(id, set);
      set.add(listener);
      return () => set.delete(listener);
    },
    /** Sends everything this writer left unsent in this browser, once. Words refused for good wait for the writer. */
    sendKept(onResult?: (id: string, result: SaveResult<T>) => void) {
      for (const { id, value } of kept()) {
        if (refusals.has(id)) continue;
        void save(id, value).then((result) => onResult?.(id, result));
      }
    },
    /** Whether leaving now would lose words: unsaved, and not kept in this browser. */
    isUnkept(id: string): boolean {
      return unkept.has(id);
    },
    /** Stops saving something that is gone. */
    stop(id: string) {
      wanted.delete(id);
      forget(id);
      saved(id);
    },
    /** Resolves once every save asked for so far has finished, with how the last one went; with nothing if none was. */
    whenSaved(id: string): Promise<SaveResult<T> | undefined> {
      return queues.get(id) ?? Promise.resolve(undefined);
    },
    /** Why the server will not keep these words as they are, if it will not, here or on an earlier visit. */
    refusalOf(id: string): string | undefined {
      return refusals.get(id) ?? (current ? (storage()?.getItem(refusedKey(current, id)) ?? undefined) : undefined);
    },
    /** Whether the last save failed and is waiting to be tried again. */
    isRetrying(id: string): boolean {
      return retries.has(id);
    },
    onRetrying(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
