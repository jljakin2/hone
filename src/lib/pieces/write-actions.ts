"use server";

import { isUuid } from "@/lib/notes/note-input";
import { signedInClient } from "@/lib/supabase/signed-in";

import { getParagraph } from "./queries";
import type { Paragraph, Sentence } from "./sentences";

/** The paragraph's revision once saved; or what went wrong, and whether the page is out of date. */
export type WriteResult = { revision?: number; error?: string; stale?: boolean };

/** Where a paragraph lives: under an idea, under a gathered note, or under a card that has left the piece. */
export type ParagraphPlace = { id: string; ideaId: string | null; noteId: string | null };

const unexpected = "That didn't save. Try again.";
const tooLong = "Keep each sentence under 2,000 characters.";
const tooSpaced = "Leave fewer blank lines between two sentences.";
const stale = "This paragraph changed in another tab or window. Reload the page to see it.";

// The database holds the same limits.
const bodyMax = 2000;
const gapMax = 200;
const sentencesMax = 1000;
const triesMax = 200;

function isSentence(value: unknown): value is Sentence {
  if (typeof value !== "object" || value === null) return false;
  const { id, gap, chosen, tries } = value as Record<string, unknown>;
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

function isParagraph(value: unknown): value is Paragraph {
  if (typeof value !== "object" || value === null) return false;
  const { placed, taken } = value as Record<string, unknown>;
  if (!Array.isArray(placed) || !Array.isArray(taken)) return false;
  const all = [...placed, ...taken];
  return all.length <= sentencesMax && all.every(isSentence) && new Set(all.map((one) => one.id)).size === all.length;
}

/** The same sentences in the text in the same order, the same ones taken out, each with the same tries and choice. */
function sameParagraph(a: Paragraph, b: Paragraph) {
  const flat = (sentences: Sentence[]) =>
    sentences.map(({ id, gap, chosen, tries }) => [id, gap, chosen, tries.map((one) => [one.id, one.body])]);
  const byId = (sentences: Sentence[]) => [...sentences].sort((x, y) => x.id.localeCompare(y.id));
  const key = (paragraph: Paragraph) => JSON.stringify([flat(paragraph.placed), flat(byId(paragraph.taken))]);
  return key(a) === key(b);
}

function placeIsValid(place: ParagraphPlace) {
  const { id, ideaId, noteId } = place;
  return isUuid(id) && [ideaId, noteId].every((one) => one === null || isUuid(one)) && !(ideaId && noteId);
}

/**
 * Saves a paragraph whole: its sentences, the ones taken out of the text, every
 * try and the one chosen. `seen` is the revision the page last had, 0 before
 * the first save; a page showing an older state is refused.
 */
export async function saveParagraph(
  pieceId: string,
  place: ParagraphPlace,
  paragraph: Paragraph,
  seen: number,
): Promise<WriteResult> {
  if (!isUuid(pieceId) || !placeIsValid(place) || !isParagraph(paragraph) || !Number.isSafeInteger(seen) || seen < 0) {
    return { error: unexpected };
  }
  const all = [...paragraph.placed, ...paragraph.taken];
  if (all.some((sentence) => sentence.tries.some((one) => one.body.length > bodyMax))) return { error: tooLong };
  if (all.some((sentence) => sentence.gap.length > gapMax)) return { error: tooSpaced };

  const supabase = await signedInClient();
  const row = (sentence: Sentence, placed: boolean) => ({
    id: sentence.id,
    placed,
    gap: sentence.gap,
    chosen: sentence.chosen,
    tries: sentence.tries,
  });
  // One transaction: the database checks every sentence and try is the writer's own.
  const { data, error } = await supabase.rpc("save_paragraph", {
    paragraph: place.id,
    piece: pieceId,
    idea: place.ideaId,
    note: place.noteId,
    seen,
    sentences: [...paragraph.placed.map((one) => row(one, true)), ...paragraph.taken.map((one) => row(one, false))],
  });
  if (error?.code === "40001") {
    // A save sent again because its answer was lost may have landed the first
    // time: if the paragraph is one revision on and holds what was sent, it did.
    const stored = await getParagraph(supabase, place.id).catch(() => null);
    if (stored?.revision === seen + 1 && sameParagraph(stored, paragraph)) return { revision: stored.revision };
    return { error: stale, stale: true };
  }
  if (error) return { error: unexpected };
  // Nothing is revalidated: the page keeps what the writer typed, and Essays reads fresh on each visit.
  return { revision: data };
}
