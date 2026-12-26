import { keptStore } from "@/lib/kept-store";
import {
  claimToken,
  dumpToken,
  ideasToken,
  isKeptClaim,
  isKeptDump,
  isKeptIdeas,
  isKeptParagraph,
  type KeptClaim,
  type KeptDump,
  type KeptIdeas,
  type KeptParagraph,
  paragraphToken,
  pieceGone,
} from "@/lib/pieces/kept";
import { keepBrainDump, keepClaim, keepIdeas, keepParagraph } from "@/lib/pieces/kept-actions";

// An atomic essay's words, saved from the page through kept stores
// (lib/kept-store.ts), as a primitive's are: every change is kept in this
// browser at once and sent behind it, so words typed offline, or just before
// the page is left or closed, are saved when the app is next open and online.
// The claim, the ideas and the brain dump are kept by the essay's id; a
// paragraph by its own.

export const claimStore = keptStore<KeptClaim>({
  prefix: "hone:claim:",
  send: keepClaim,
  isValue: isKeptClaim,
  tokenOf: (value) => claimToken(value.claim),
  where: (id) => `/pieces/${id}`,
});

export const ideasStore = keptStore<KeptIdeas>({
  prefix: "hone:ideas:",
  send: keepIdeas,
  isValue: isKeptIdeas,
  tokenOf: (value) => ideasToken(value.ideas),
  where: (id) => `/pieces/${id}`,
});

export const dumpStore = keptStore<KeptDump>({
  prefix: "hone:dump:",
  send: keepBrainDump,
  isValue: isKeptDump,
  tokenOf: (value) => dumpToken(value.text),
  where: (id) => `/pieces/${id}`,
});

export const paragraphStore = keptStore<KeptParagraph>({
  prefix: "hone:paragraph:",
  send: keepParagraph,
  isValue: isKeptParagraph,
  tokenOf: (value) => paragraphToken(value.paragraph),
  where: (_id, value) => (value ? `/pieces/${value.pieceId}/write` : undefined),
});

/**
 * Sends every essay's words this writer left unsent in this browser, once, from
 * whichever page they open next. Words for an essay that has gone are let go.
 */
export function sendKeptPieces() {
  claimStore.sendKept((id, result) => result.error === pieceGone && claimStore.stop(id));
  ideasStore.sendKept((id, result) => result.error === pieceGone && ideasStore.stop(id));
  dumpStore.sendKept((id, result) => result.error === pieceGone && dumpStore.stop(id));
  paragraphStore.sendKept((id, result) => result.error === pieceGone && paragraphStore.stop(id));
}
