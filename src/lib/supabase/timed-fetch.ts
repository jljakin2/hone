// A request to Supabase that gets no answer would otherwise hold a page on
// its placeholder for ever. Each one is given up after a limit, so the page
// fails where the writer can see it and retry (components/saving/load-failed.tsx).

/** Reads are given up after this long: a page says it could not load within about 8 seconds. */
export const readWithin = 6000;
/** A write, or a function that may do real work, such as an import's batch or the vault's sort, gets longer. */
export const writeWithin = 30_000;

/** When the reads of one page stop being waited for: set by the first of them. */
export type Deadline = { at: number };

/**
 * `fetch` with a time limit. Given a page's deadline, every read made while
 * drawing that page shares it: the reads run one behind another, in the frame
 * and then the page, and each waiting its own six seconds would add up.
 */
export function timedFetch(shared?: Deadline): typeof fetch {
  return (input, init) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const read = method === "GET" || method === "HEAD";
    let wait = read ? readWithin : writeWithin;
    // Drawing a page writes nothing: a database function it calls is a read like the rest.
    if (shared) {
      if (!shared.at) shared.at = Date.now() + readWithin;
      wait = Math.max(0, shared.at - Date.now());
    }
    const limit = AbortSignal.timeout(wait);
    return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit }).catch((error: unknown) => {
      // Supabase's client sends a read again when it times out, each try waiting longer. Given up is given up.
      if (limit.aborted) throw new DOMException("Supabase did not answer in time.", "AbortError");
      throw error;
    });
  };
}
