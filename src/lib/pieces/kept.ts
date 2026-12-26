// An atomic essay's words as this device keeps them until the server has them
// (lib/kept-store.ts): the claim, the ideas, the brain dump and each paragraph.
// Plain data and the marks made from it, shared by the page and the server.

import { isUuid } from "@/lib/notes/note-input";
import { isBases, tokenOf } from "@/lib/token";

import { parseClaim, parseIdea } from "./piece-input";
import type { Idea } from "./queries";
import type { Paragraph, Sentence } from "./sentences";

/** Where a paragraph lives: under an idea, under a gathered note, or under a card that has left the piece. */
export type ParagraphPlace = { id: string; ideaId: string | null; noteId: string | null };

export type KeptClaim = { claim: string; bases?: string[] };
export type KeptIdeas = { ideas: Idea[]; bases?: string[] };
export type KeptDump = { text: string; bases?: string[] };
export type KeptParagraph = { pieceId: string; place: ParagraphPlace; paragraph: Paragraph; bases?: string[] };

/** Said when the atomic essay was deleted while its words were on their way. */
export const pieceGone = "This atomic essay was deleted, so these words were not kept.";

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function isKeptClaim(value: unknown): value is KeptClaim {
  return isObject(value) && typeof value.claim === "string" && isBases(value.bases);
}

export function isKeptIdeas(value: unknown): value is KeptIdeas {
  return (
    isObject(value) &&
    Array.isArray(value.ideas) &&
    value.ideas.every((one) => isObject(one) && isUuid(one.id) && typeof one.body === "string") &&
    isBases(value.bases)
  );
}

export function isKeptDump(value: unknown): value is KeptDump {
  return isObject(value) && typeof value.text === "string" && isBases(value.bases);
}

// The database holds the same limits.
const sentencesMax = 1000;
const triesMax = 200;

function isSentence(value: unknown): value is Sentence {
  if (!isObject(value)) return false;
  const { id, gap, chosen, tries } = value;
  return (
    isUuid(id) &&
    typeof gap === "string" &&
    /^[ \t\r\n]*$/.test(gap) &&
    Array.isArray(tries) &&
    tries.length >= 1 &&
    tries.length <= triesMax &&
    tries.every((one) => isUuid(one?.id) && typeof one.body === "string" && one.body.length > 0) &&
    tries.some((one) => one.id === chosen)
  );
}

export function isParagraph(value: unknown): value is Paragraph {
  if (!isObject(value)) return false;
  const { placed, taken } = value;
  if (!Array.isArray(placed) || !Array.isArray(taken)) return false;
  const all = [...placed, ...taken];
  return all.length <= sentencesMax && all.every(isSentence) && new Set(all.map((one) => one.id)).size === all.length;
}

export function isPlace(value: unknown): value is ParagraphPlace {
  if (!isObject(value)) return false;
  const { id, ideaId, noteId } = value;
  return isUuid(id) && [ideaId, noteId].every((one) => one === null || isUuid(one)) && !(ideaId && noteId);
}

export function isKeptParagraph(value: unknown): value is KeptParagraph {
  return isObject(value) && isUuid(value.pieceId) && isPlace(value.place) && isParagraph(value.paragraph) && isBases(value.bases);
}

/** The same sentences in the text in the same order, the same ones taken out, each with the same tries and choice. */
export function paragraphKey(paragraph: Paragraph): string {
  const flat = (sentences: Sentence[]) =>
    sentences.map(({ id, gap, chosen, tries }) => [id, gap, chosen, tries.map((one) => [one.id, one.body])]);
  const byId = (sentences: Sentence[]) => [...sentences].sort((x, y) => x.id.localeCompare(y.id));
  return JSON.stringify([flat(paragraph.placed), flat(byId(paragraph.taken))]);
}

// Each mark is made from the words as the server stores them, so the page's and the server's agree.

export const claimToken = (claim: string) => tokenOf(parseClaim(claim) ?? claim);

/** An idea emptied and not yet taken out is left as the server has it, so it is not part of the mark. */
export const ideasToken = (ideas: Idea[]) =>
  tokenOf(JSON.stringify(ideas.flatMap(({ id, body }) => (parseIdea(body) ? [[id.toLowerCase(), parseIdea(body)]] : []))));

export const dumpToken = (text: string) => tokenOf(text);

export const paragraphToken = (paragraph: Paragraph) => tokenOf(paragraphKey(paragraph));
