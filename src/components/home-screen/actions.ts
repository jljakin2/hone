"use server";

import { isUuid } from "@/lib/notes/note-input";
import { signedInClient } from "@/lib/supabase/signed-in";

import { drawnAtOnce, drawPrimitives, type Memory, readMemories } from "./memories";

const idsIn = (shown: string[]) => (Array.isArray(shown) ? shown.slice(0, drawnAtOnce).filter(isUuid) : []);

/** A few other primitives at random, in place of the ones shown. */
export async function drawAgain(shown: string[]): Promise<Memory[]> {
  return drawPrimitives(await signedInClient(), idsIn(shown));
}

/** The ones shown as they are now, without any that is gone. */
export async function readShown(shown: string[]): Promise<Memory[]> {
  return readMemories(await signedInClient(), idsIn(shown));
}
