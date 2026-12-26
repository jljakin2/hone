import { saveCapture } from "@/lib/notes/capture-actions";
import { clearScopes, keptStore } from "@/lib/kept-store";
import { isBases, tokenOf } from "@/lib/token";

import { clearImages } from "./image-store";

// Saving captures from the page, through the kept store (lib/kept-store.ts):
// the inbox puts kept words back when it opens, and the card says quietly
// when a save failed and is being tried again. Like every other store, it
// sends the marks of the server's copies this device has seen, so a capture
// changed on another device meanwhile is not overwritten: both are kept.

export { closeScope, currentScope, openScope, retryAfter, writerOf } from "@/lib/kept-store";

export type Kept = { id: string; body: string; createdAt: string };

type Value = { body: string; createdAt: string; bases?: string[] };

const store = keptStore<Value>({
  prefix: "hone:capture:",
  send: (writer, id, { body, createdAt, bases }) =>
    bases ? saveCapture(writer, id, body, createdAt, bases) : saveCapture(writer, id, body, createdAt),
  isValue: (value): value is Value =>
    !!value &&
    typeof value === "object" &&
    "body" in value &&
    "createdAt" in value &&
    typeof value.body === "string" &&
    typeof value.createdAt === "string" &&
    isBases("bases" in value ? value.bases : undefined),
  tokenOf: (value) => tokenOf(value.body),
  where: (id) => `/notes/${id}`,
});

/**
 * On signing out: stops every save still waiting and forgets held images.
 * Kept words stay on the device under their writer (lib/kept-store.ts).
 */
export function clearKept() {
  void clearImages();
  clearScopes();
}

export const { refusalOf, isRetrying, onRetrying, forget, whenSaved } = store;

/**
 * Tells the store the server's copy of a capture as the page loaded it, so a
 * later save can tell whether it changed somewhere else. Words kept here on
 * an earlier visit for a copy that has changed since are set aside at once.
 */
export function seen(id: string, body: string, createdAt: string) {
  return store.open(id, { body, createdAt }).kept?.body;
}

/** This device's words for a capture that changed somewhere else, kept beside the saved copy. */
export function asideOf(id: string): string[] {
  return store.asideOf(id).map((value) => value.body);
}

export function hasAside(id: string): boolean {
  return store.asideOf(id).length > 0;
}

/** Lets go of words set aside: the writer put them back, or does not want them. */
export function dropAside(id: string, body: string) {
  const value = store.asideOf(id).find((one) => one.body === body);
  if (value) store.dropAside(id, value);
}

/** Tells the card showing a capture that its words were set aside, with the saved copy. */
export function onAside(id: string, listener: (saved: string | undefined) => void) {
  return store.onAside(id, (current) => listener(current?.body));
}

/** Sends every capture this writer left unsent in this browser, from whichever page opens. */
export function sendKeptCaptures() {
  store.sendKept();
}

/** Stops saving a capture that is gone: emptied, or never written in. */
export const stop = store.stop;

export function keep(id: string, body: string, createdAt: string) {
  store.keep(id, { body, createdAt });
}

/** Words the signed-in writer typed in this browser that may not have reached the server. */
export function keptCaptures(): Kept[] {
  return store.kept().map(({ id, value }) => ({ id, ...value }));
}

export function save(id: string, body: string, createdAt: string) {
  return store.save(id, { body, createdAt });
}
