import type { EmbedFile } from "@/lib/vault/embeds";

// What the embeds of each note turned out to be, kept for this page in the
// browser, by scope then target: a file with when its address was signed, or
// null for one not in Hone. A field that opens on them draws them at once, so
// nothing below an image moves when it is drawn. Kept apart from the editor so
// the page can fill it before the editor has loaded.

export type Known = { file: EmbedFile | null; at: number };

const known = new Map<string, Map<string, Known>>();

/**
 * Keeps what these targets turned out to be: each file found, and null for
 * the rest. An answer older than the one kept for a target is not kept.
 */
export function rememberEmbeds(scope: string, targets: string[], files: EmbedFile[], at: number) {
  const kept = known.get(scope) ?? known.set(scope, new Map()).get(scope)!;
  const byTarget = new Map(files.map((file) => [file.target, file]));
  for (const target of targets) {
    if ((kept.get(target)?.at ?? -Infinity) > at) continue;
    kept.set(target, { file: byTarget.get(target) ?? null, at });
  }
}

/**
 * When addresses the server signed at `signedAt` count as signed, by this
 * browser's clock: no later than now, should the browser's clock run behind
 * the server's; earlier, if they came from a page kept for Back.
 */
export const signedBy = (signedAt: number) => Math.min(Date.now(), signedAt);

/** What is known of this scope's targets. */
export function knownEmbeds(scope: string): ReadonlyMap<string, Known> {
  return known.get(scope) ?? new Map();
}

/** Forgets everything; for tests. */
export function forgetEmbeds() {
  known.clear();
}
