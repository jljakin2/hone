import { noteWords } from "@/lib/pieces/queries";
import type { Client } from "@/lib/supabase/signed-in";

import { isKind, thingOf, type Thing } from "./kinds";
import { noteLabel, opening } from "./label";

/** One of the writer's own notes, offered as a link: its title, how it starts, and its words to read before deciding. */
export type SuggestedLink = {
  id: string;
  title: string;
  thing: Thing;
  opening: string;
  words: string;
  /** Whether `words` stops before the note does. */
  cut: boolean;
};

const foundAtOnce = 12;

/**
 * The notes this one might link to, the likeliest first. Everything about how
 * they are found is behind this one function: the database's `suggest_links`
 * weighs shared tags, links two steps away and uncommon words (decision
 * 0056). It returns the writer's own notes and nothing about why. Null when
 * they could not be read, as on a database that does not have it yet.
 */
export async function findSuggestedLinks(supabase: Client, noteId: string): Promise<SuggestedLink[] | null> {
  const { data, error } = await supabase.rpc("suggest_links", { p_note: noteId, p_limit: foundAtOnce });
  if (error) return null;
  return data.map((note) => {
    const words = noteWords(note).trim();
    return {
      id: note.id,
      title: noteLabel({ title: note.title, body: words }),
      thing: thingOf(isKind(note.kind) ? note.kind : null, note.in_inbox),
      opening: opening(words),
      words,
      cut: note.cut,
    };
  });
}
