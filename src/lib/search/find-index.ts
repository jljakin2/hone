import { markOf } from "@/components/shell/mark";
import { isKind, isSourceType, kindLabels, sourceTypeLabels, thingOf } from "@/lib/notes/kinds";
import { firstLine } from "@/lib/notes/label";
import { listPieces, noteTextColumns, noteWords } from "@/lib/pieces/queries";
import { steps } from "@/lib/pieces/step";
import { everyPage } from "@/lib/supabase/every-page";
import type { createClient } from "@/lib/supabase/server";
import { listCountedTags } from "@/lib/tags/queries";

import type { Found } from "./find";

type Client = Awaited<ReturnType<typeof createClient>>;

// A second line is for telling two things apart, not for reading.
const lineMax = 140;

const stepMarks = ["step-1", "step-2", "step-3", "step-4"] as const;

/** The first line of a note's words that says something: a heading over them, such as a template's "Quote", only names what follows. */
const firstSentence = (words: string) => firstLine(words.replace(/^[^\S\n]*#{1,6}[^\S\n].*$/gm, "")) || firstLine(words);

const items = (count: number) => `${count.toLocaleString("en-GB")} ${count === 1 ? "item" : "items"}`;

/**
 * Everything the writer can go to by name: every note wherever it is kept,
 * every essay written here and every tag. Row-level security limits it to
 * their workspace. A note's second line is the first of its own words, without
 * the lines a vault file opens and closes with (lib/vault/scaffold.ts).
 */
export async function readFindIndex(supabase: Client): Promise<Found[]> {
  const [notes, pieces, tags] = await Promise.all([
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select(`id, kind, in_inbox, source_type, updated_at, ${noteTextColumns}`)
        .order("updated_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    listPieces(supabase),
    listCountedTags(supabase),
  ]);

  const found: Found[] = notes.map((note) => {
    const kind = isKind(note.kind) ? note.kind : null;
    const thing = thingOf(kind, note.in_inbox);
    const words = noteWords(note);
    const title = note.title.trim() || firstLine(words);
    const said = firstSentence(words);
    const line = said && said !== title ? said.slice(0, lineMax) : undefined;
    const sourceType = isSourceType(note.source_type) ? note.source_type : null;
    const from = note.source?.trim();
    const fact =
      thing === "source"
        ? sourceType
          ? sourceTypeLabels[sourceType].one
          : undefined
        : thing === "primitive"
          ? [kind && kindLabels[kind], from].filter(Boolean).join(" · ") || undefined
          : thing === "atomic essay"
            ? "Done"
            : from || undefined;
    return {
      key: `note-${note.id}`,
      kind: thing === "atomic essay" ? "essay" : thing,
      href: `/notes/${note.id}`,
      title,
      line,
      fact,
      mark: markOf({ kind, inInbox: note.in_inbox, sourceType: kind === "source" ? sourceType : null }),
      at: note.updated_at,
    };
  });

  for (const piece of pieces) {
    found.push({
      key: `piece-${piece.id}`,
      kind: "essay",
      href: `/pieces/${piece.id}`,
      title: piece.claim.trim(),
      fact: piece.doneAt ? "Done" : piece.step,
      mark: piece.doneAt ? "essay" : stepMarks[steps.indexOf(piece.step)],
      at: piece.updatedAt,
    });
  }

  for (const tag of tags) {
    found.push({ key: `tag-${tag.id}`, kind: "tag", href: `/tags/${tag.id}`, title: tag.name, fact: items(tag.items), mark: "tag" });
  }
  return found;
}
