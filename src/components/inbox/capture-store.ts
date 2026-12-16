import { saveCapture } from "@/lib/notes/capture-actions";

import { clearImages } from "./image-store";

// Saving captures from the page. Each capture's saves run one after another,
// and a save that a newer one has overtaken is skipped. Until a save lands,
// the words are also kept in this browser, so a reload or a lost connection
// loses nothing; the inbox puts them back when it opens. A save that fails is
// tried again on its own, later and later, and the card says so quietly.
//
// What is kept belongs to the writer and workspace signed in, its scope: only
// their words are put back, and signing out forgets everyone's and stops every
// save still waiting, so nothing typed by one writer reaches another.

const prefix = "hone:capture:";

/** The signed-in writer and workspace, as `user:workspace`, while the app around the page is there. */
let current: string | null = null;
/**
 * Whose captures these are: the last scope opened, until signing out or
 * someone else signing in. The app around the page can go for a moment, as
 * it reloads, and their saves wait for it rather than being lost.
 */
let owner: string | null = null;

export type Kept = { id: string; body: string; createdAt: string };

const queues = new Map<string, Promise<unknown>>();
const wanted = new Map<string, string>();
const retries = new Map<string, { timer: ReturnType<typeof setTimeout>; tries: number }>();
// Saves the server refused for good, such as words too long for one note, and why.
const refusals = new Map<string, string>();
const listeners = new Set<() => void>();

/** First try again after this long, doubling each time up to the most. */
export const retryAfter = { first: 2000, most: 30_000 };

function notify() {
  for (const listener of listeners) listener();
}

/** Keeps and saves for this writer and workspace from now on. */
export function openScope(scope: string) {
  current = owner = scope;
}

/** The writer a scope belongs to, whom the server checks is still the one signed in. */
export function writerOf(scope: string): string {
  return scope.split(":")[0];
}

/** The writer and workspace whose captures are kept and saved now, if anyone's. */
export function currentScope(): string | null {
  return owner;
}

/** Stops keeping and saving for this scope, if it is still the one open. */
export function closeScope(scope: string) {
  if (current === scope) current = null;
}

/**
 * On signing out: forgets every writer's kept words and images, stops every
 * save still waiting, and keeps nothing more until someone signs in.
 */
export function clearKept() {
  void clearImages();
  current = owner = null;
  for (const { timer } of retries.values()) clearTimeout(timer);
  retries.clear();
  refusals.clear();
  wanted.clear();
  const store = storage();
  if (store) {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
    for (const key of keys) if (key?.startsWith(prefix)) store.removeItem(key);
  }
  notify();
}

function retryLater(id: string, body: string, createdAt: string, scope: string) {
  const tries = (retries.get(id)?.tries ?? 0) + 1;
  clearTimeout(retries.get(id)?.timer);
  const wait = Math.min(retryAfter.most, retryAfter.first * 2 ** (tries - 1));
  const timer = setTimeout(() => {
    if (wanted.get(id) === body && owner === scope) void save(id, body, createdAt);
  }, wait);
  const wasFailing = retries.has(id);
  retries.set(id, { timer, tries });
  if (!wasFailing) notify();
}

function saved(id: string) {
  const retry = retries.get(id);
  const refused = refusals.delete(id);
  if (retry) {
    clearTimeout(retry.timer);
    retries.delete(id);
  }
  if (retry || refused) notify();
}

function refuse(id: string, reason: string) {
  saved(id);
  refusals.set(id, reason);
  notify();
}

/** Why the server will not keep this capture's words as they are, if it will not. */
export function refusalOf(id: string): string | undefined {
  return refusals.get(id);
}

/** Whether this capture's last save failed and is waiting to be tried again. */
export function isRetrying(id: string): boolean {
  return retries.has(id);
}

export function onRetrying(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Stops saving a capture that is gone: emptied, or never written in. */
export function stop(id: string) {
  wanted.delete(id);
  saved(id);
  forget(id);
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function keep(id: string, body: string, createdAt: string) {
  if (!owner) return;
  try {
    storage()?.setItem(`${prefix}${owner}:${id}`, JSON.stringify({ body, createdAt }));
  } catch {
    // Storage full or refused: the save to the server still runs.
  }
}

export function forget(id: string, scope = owner) {
  if (scope) storage()?.removeItem(`${prefix}${scope}:${id}`);
}

/** Words the signed-in writer typed in this browser that may not have reached the server. */
export function keptCaptures(): Kept[] {
  const store = storage();
  if (!store || !current) return [];
  const mine = `${prefix}${current}:`;
  const found: Kept[] = [];
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
  for (const key of keys) {
    if (!key?.startsWith(mine)) continue;
    try {
      const value: unknown = JSON.parse(store.getItem(key) ?? "");
      if (
        value &&
        typeof value === "object" &&
        "body" in value &&
        "createdAt" in value &&
        typeof value.body === "string" &&
        typeof value.createdAt === "string"
      ) {
        found.push({ id: key.slice(mine.length), body: value.body, createdAt: value.createdAt });
      }
    } catch {
      store.removeItem(key);
    }
  }
  return found;
}

export function save(id: string, body: string, createdAt: string): Promise<{ error?: string; refused?: true }> {
  const scope = owner;
  if (!scope) return Promise.resolve({ error: "Not signed in." });
  wanted.set(id, body);
  // Overtaken by a newer save, or by signing out or another writer signing in.
  const stale = () => wanted.get(id) !== body || owner !== scope;
  const run = (queues.get(id) ?? Promise.resolve())
    .then(async (): Promise<{ error?: string; refused?: true }> => {
      if (stale()) return {};
      // The app around the page is away for a moment: wait for it.
      if (current !== scope) return { error: "Not saved yet." };
      return saveCapture(writerOf(scope), id, body, createdAt);
    })
    .catch(() => ({ error: "Not saved yet." }))
    .then((result) => {
      if (stale()) return result;
      if (result.error && "refused" in result && result.refused) refuse(id, result.error);
      else if (result.error) retryLater(id, body, createdAt, scope);
      else {
        saved(id);
        forget(id, scope);
      }
      return result;
    });
  queues.set(id, run);
  return run;
}

/** Resolves once every save asked for so far has finished. */
export function whenSaved(id: string): Promise<unknown> {
  return queues.get(id) ?? Promise.resolve();
}
