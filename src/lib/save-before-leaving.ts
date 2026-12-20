// What each field open on the page does to save its words before the app goes
// back or forward by key: true once they are saved, false if the save failed.

type Saver = () => Promise<boolean>;

const savers = new Set<Saver>();
const retryListeners = new Set<() => void>();

/** Saves this field's words before back or forward, until the returned function is called. */
export function saveBeforeLeaving(saver: Saver): () => void {
  savers.add(saver);
  return () => savers.delete(saver);
}

// How many saves are being sent again after failing to reach the server.
let retrying = 0;

/**
 * Says a save did not reach the server and is being sent again, until the
 * returned function is called: back or forward stays while any is.
 */
export function saveRetrying(): () => void {
  retrying++;
  for (const listener of retryListeners) listener();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    retrying--;
  };
}

/**
 * Saves every open field's words now: true once all are saved, false if any
 * failed or is being tried again. A key refused is dropped: a save landing
 * later never moves the page on its own.
 */
export async function savedBeforeLeaving(): Promise<boolean> {
  let listener = () => {};
  const failing = new Promise<boolean>((resolve) => retryListeners.add((listener = () => resolve(false))));
  const saved = Promise.all([...savers].map((saver) => saver().catch(() => false))).then((results) => results.every(Boolean));
  if (retrying) listener();
  try {
    return await Promise.race([saved, failing]);
  } finally {
    retryListeners.delete(listener);
  }
}
