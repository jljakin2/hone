const failed = "That didn't save. Try again.";

// How many things are not saved yet. While any is, leaving the page asks first.
let unsaved = 0;

function askFirst(event: BeforeUnloadEvent) {
  event.preventDefault();
}

/** Makes leaving the page ask first, until the returned function is called. */
export function holdLeaving(): () => void {
  if (unsaved++ === 0) window.addEventListener("beforeunload", askFirst);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--unsaved === 0) window.removeEventListener("beforeunload", askFirst);
  };
}

/**
 * Runs a server action, reading a failed request as an error like any other.
 * Until it is done, closing or reloading the page asks the writer first.
 */
export async function attempt<T extends { error?: string }>(action: () => Promise<T>): Promise<T | { error: string }> {
  const release = holdLeaving();
  try {
    return await action();
  } catch {
    return { error: failed };
  } finally {
    release();
  }
}
