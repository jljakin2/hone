"use server";

import { isUuid } from "@/lib/notes/note-input";
import { signedInClient } from "@/lib/supabase/signed-in";

import { drawnAtOnce, drawPrimitives, type Memory } from "./memories";

/** A few other primitives at random, in place of the ones shown. */
export async function drawAgain(shown: string[]): Promise<Memory[]> {
  const not = Array.isArray(shown) ? shown.slice(0, drawnAtOnce).filter(isUuid) : [];
  return drawPrimitives(await signedInClient(), not);
}
