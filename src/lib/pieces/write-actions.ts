"use server";

import { isUuid } from "@/lib/notes/note-input";
import { signedInClient } from "@/lib/supabase/signed-in";

import { isParagraph, isPlace, paragraphKey, type ParagraphPlace, pieceGone } from "./kept";
import { getParagraph } from "./queries";
import type { Paragraph, Sentence } from "./sentences";

/** The paragraph's revision once saved; or what went wrong, whether the page is out of date, the essay is gone, or the words can never be saved as they are. */
export type WriteResult = { revision?: number; error?: string; stale?: boolean; gone?: boolean; refused?: boolean };

export type { ParagraphPlace } from "./kept";

const unexpected = "That didn't save. Try again.";
const tooLong = "Keep each sentence under 2,000 characters.";
const tooSpaced = "Leave fewer blank lines between two sentences.";
const stale = "This paragraph changed in another tab or window. Reload the page to see it.";

// The database holds the same limits.
const bodyMax = 2000;
const gapMax = 200;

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
  if (!isUuid(pieceId) || !isPlace(place) || !isParagraph(paragraph) || !Number.isSafeInteger(seen) || seen < 0) {
    return { error: unexpected };
  }
  const all = [...paragraph.placed, ...paragraph.taken];
  if (all.some((sentence) => sentence.tries.some((one) => one.body.length > bodyMax))) return { error: tooLong, refused: true };
  if (all.some((sentence) => sentence.gap.length > gapMax)) return { error: tooSpaced, refused: true };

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
    if (stored?.revision === seen + 1 && paragraphKey(stored) === paragraphKey(paragraph)) return { revision: stored.revision };
    return { error: stale, stale: true };
  }
  // The essay was deleted: trying again would not bring it back.
  if (error?.code === "P0002") return { error: pieceGone, gone: true };
  if (error) return { error: unexpected };
  // Nothing is revalidated: the page keeps what the writer typed, and Essays reads fresh on each visit.
  return { revision: data };
}
