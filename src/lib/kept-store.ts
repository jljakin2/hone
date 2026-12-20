// Saving from the page without a save step. Each thing's saves run one after
// another, and a save that a newer one has overtaken is skipped. Until a save
// lands, what was typed is also kept in this browser, so a reload or a lost
// connection loses nothing. A save that fails is tried again on its own,
// later and later; one the server refuses for good stops and says why.
//
// What is kept belongs to the writer and workspace signed in, its scope: only
// their words are put back, and signing out forgets everyone's and stops every
// save still waiting, so nothing typed by one writer reaches another.
//
// The inbox's captures (capture-store.ts) and filed notes (note-store.ts) each
// have a store of their own, sharing the scope.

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

export type SaveResult = { error?: string; refused?: true };

const stores = new Set<{ clear: () => void }>();

/** Keeps and saves for this writer and workspace from now on. */
export function openScope(scope: string) {
  current = owner = scope;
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

/** On signing out: every store forgets every writer's words and stops every save still waiting. */
export function clearScopes() {
  current = owner = null;
  for (const store of stores) store.clear();
}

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
  send: (writer: string, id: string, value: T) => Promise<SaveResult>;
  /** Whether something read back from the browser is a value of this store. */
  isValue: (value: unknown) => value is T;
};

export function keptStore<T>({ prefix, send, isValue }: StoreOptions<T>) {
  const queues = new Map<string, Promise<SaveResult>>();
  // What was last asked to be saved, as JSON, to tell an overtaken save.
  const wanted = new Map<string, string>();
  const retries = new Map<string, { timer: ReturnType<typeof setTimeout>; tries: number }>();
  // Saves the server refused for good, and why. Each is also marked in the
  // browser, apart from the words, so a later visit neither sends them again
  // nor hides why they were not kept.
  const refusals = new Map<string, string>();
  const refusedPrefix = prefix.replace(/^hone:/, "hone:refused:");
  const refusedKey = (scope: string, id: string) => `${refusedPrefix}${scope}:${id}`;
  const listeners = new Set<() => void>();

  function notify() {
    for (const listener of listeners) listener();
  }

  function clear() {
    for (const { timer } of retries.values()) clearTimeout(timer);
    retries.clear();
    refusals.clear();
    wanted.clear();
    const store = storage();
    if (store) {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
      for (const key of keys) if (key?.startsWith(prefix) || key?.startsWith(refusedPrefix)) store.removeItem(key);
    }
    notify();
  }
  stores.add({ clear });

  function retryLater(id: string, value: T, scope: string) {
    const tries = (retries.get(id)?.tries ?? 0) + 1;
    clearTimeout(retries.get(id)?.timer);
    const wait = Math.min(retryAfter.most, retryAfter.first * 2 ** (tries - 1));
    const timer = setTimeout(() => {
      if (wanted.get(id) === JSON.stringify(value) && owner === scope) void save(id, value);
    }, wait);
    const wasFailing = retries.has(id);
    retries.set(id, { timer, tries });
    if (!wasFailing) notify();
  }

  function saved(id: string, scope = owner) {
    const retry = retries.get(id);
    const refused = refusals.delete(id);
    if (scope) storage()?.removeItem(refusedKey(scope, id));
    if (retry) {
      clearTimeout(retry.timer);
      retries.delete(id);
    }
    if (retry || refused) notify();
  }

  function refuse(id: string, reason: string, scope: string) {
    saved(id, scope);
    refusals.set(id, reason);
    try {
      if (reason !== someoneElseSignedIn) storage()?.setItem(refusedKey(scope, id), reason);
    } catch {
      // Storage full or refused: the reason still shows on this page.
    }
    notify();
  }

  function keep(id: string, value: T) {
    if (!owner) return;
    try {
      storage()?.setItem(`${prefix}${owner}:${id}`, JSON.stringify(value));
    } catch {
      // Storage full or refused: the save to the server still runs.
    }
  }

  function forget(id: string, scope = owner) {
    if (scope) storage()?.removeItem(`${prefix}${scope}:${id}`);
  }

  /** What the signed-in writer typed in this browser that may not have reached the server. */
  function kept(): { id: string; value: T }[] {
    const store = storage();
    if (!store || !current) return [];
    const mine = `${prefix}${current}:`;
    const found: { id: string; value: T }[] = [];
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const key of keys) {
      if (!key?.startsWith(mine)) continue;
      try {
        const value: unknown = JSON.parse(store.getItem(key) ?? "");
        if (isValue(value)) found.push({ id: key.slice(mine.length), value });
      } catch {
        store.removeItem(key);
      }
    }
    return found;
  }

  function save(id: string, value: T): Promise<SaveResult> {
    const scope = owner;
    if (!scope) return Promise.resolve({ error: "Not signed in." });
    const asked = JSON.stringify(value);
    wanted.set(id, asked);
    // Overtaken by a newer save, or by signing out or another writer signing in.
    const stale = () => wanted.get(id) !== asked || owner !== scope;
    const run = (queues.get(id) ?? Promise.resolve())
      .then(async (): Promise<SaveResult> => {
        if (stale()) return {};
        // The app around the page is away for a moment: wait for it.
        if (current !== scope) return { error: "Not saved yet." };
        return send(writerOf(scope), id, value);
      })
      .catch((): SaveResult => ({ error: "Not saved yet." }))
      .then((result) => {
        if (stale()) return result;
        if (result.error && result.refused) refuse(id, result.error, scope);
        else if (result.error) retryLater(id, value, scope);
        else {
          saved(id, scope);
          forget(id, scope);
        }
        return result;
      });
    queues.set(id, run);
    return run;
  }

  return {
    keep,
    forget,
    kept,
    save,
    /** Stops saving something that is gone. */
    stop(id: string) {
      wanted.delete(id);
      saved(id);
      forget(id);
    },
    /** Resolves once every save asked for so far has finished, with how the last one went; with nothing if none was. */
    whenSaved(id: string): Promise<SaveResult | undefined> {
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
