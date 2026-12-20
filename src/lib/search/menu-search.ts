import type { SupabaseClient } from "@supabase/supabase-js";

import { noteLabel } from "@/lib/notes/label";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type FoundNote = { id: string; label: string };
export type FoundPiece = { id: string; claim: string };

// Row-level security limits every query here to the signed-in writer's workspace.

const recentCount = 5;
const notesShown = 8;
const piecesShown = 5;

/** The notes the writer changed last, in the inbox or filed. */
export async function recentNotes(supabase: Client, signal: AbortSignal): Promise<FoundNote[]> {
  const { data, error } = await supabase
    .from("notes")
    .select("id, title, body")
    .order("updated_at", { ascending: false })
    .limit(recentCount)
    .abortSignal(signal);
  if (error) throw error;
  return data.map((row) => ({ id: row.id, label: noteLabel(row) }));
}

/** The words of a search, as Postgres prefixes, so a word half typed already matches: `notebo:* & draft:*`. */
export function prefixQuery(search: string): string {
  const words = search.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.map((word) => `${word}:*`).join(" & ");
}

/** A search as a pattern for `ilike`, with its own wildcards taken literally. */
export function containsPattern(search: string): string {
  return `%${search.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * Notes whose title holds the search, then notes with its words inside them;
 * and essays whose claim holds it.
 */
export async function searchMenu(
  supabase: Client,
  search: string,
  signal: AbortSignal,
): Promise<{ notes: FoundNote[]; pieces: FoundPiece[] }> {
  const pattern = containsPattern(search);
  const words = prefixQuery(search);
  const notes = () =>
    supabase.from("notes").select("id, title, body").order("updated_at", { ascending: false }).limit(notesShown).abortSignal(signal);

  const [byTitle, byWords, pieces] = await Promise.all([
    notes().ilike("title", pattern),
    words ? notes().textSearch("search", words, { config: "english" }) : null,
    supabase
      .from("pieces")
      .select("id, claim")
      .ilike("claim", pattern)
      .order("updated_at", { ascending: false })
      .limit(piecesShown)
      .abortSignal(signal),
  ]);
  if (byTitle.error) throw byTitle.error;
  if (byWords?.error) throw byWords.error;
  if (pieces.error) throw pieces.error;

  const seen = new Set<string>();
  const found: FoundNote[] = [];
  for (const row of [...byTitle.data, ...(byWords?.data ?? [])]) {
    if (seen.has(row.id) || found.length >= notesShown) continue;
    seen.add(row.id);
    found.push({ id: row.id, label: noteLabel(row) });
  }
  return { notes: found, pieces: pieces.data };
}
