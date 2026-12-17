import { saveCapture } from "@/lib/notes/capture-actions";
import { clearScopes, keptStore } from "@/lib/kept-store";

import { clearImages } from "./image-store";

// Saving captures from the page, through the kept store (lib/kept-store.ts):
// the inbox puts kept words back when it opens, and the card says quietly
// when a save failed and is being tried again.

export { closeScope, currentScope, openScope, retryAfter, writerOf } from "@/lib/kept-store";

export type Kept = { id: string; body: string; createdAt: string };

type Value = { body: string; createdAt: string };

const store = keptStore<Value>({
  prefix: "hone:capture:",
  send: (writer, id, { body, createdAt }) => saveCapture(writer, id, body, createdAt),
  isValue: (value): value is Value =>
    !!value &&
    typeof value === "object" &&
    "body" in value &&
    "createdAt" in value &&
    typeof value.body === "string" &&
    typeof value.createdAt === "string",
});

/**
 * On signing out: forgets every writer's kept words and images, stops every
 * save still waiting, and keeps nothing more until someone signs in.
 */
export function clearKept() {
  void clearImages();
  clearScopes();
}

export const { refusalOf, isRetrying, onRetrying, forget, whenSaved } = store;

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
