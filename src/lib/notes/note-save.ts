import type { Client } from "@/lib/supabase/signed-in";

import { isKind, type Kind } from "./kinds";
import { bodyMax, isUuid, sourceMax, sourcePageMax, titleMax } from "./note-input";

// A filed note saves as it is typed (decision 0016). The page sends the whole
// note each time; the last save to arrive is the note.

export type NoteFields = {
  title: string;
  kind: Kind;
  source: string;
  /** Where in the source. Words kept in a browser before notes had it come without it, and leave it as it is. */
  sourcePage?: string;
  body: string;
};

export type NoteSaveResult = { error?: string; refused?: true };

const unexpected = "Not saved yet.";

/** Said when the note was deleted while its words were on their way. */
export const goneRefusal = "This note is gone, so these words were not kept.";

export function isNoteFields(value: unknown): value is NoteFields {
  return (
    !!value &&
    typeof value === "object" &&
    "title" in value &&
    "kind" in value &&
    "source" in value &&
    "body" in value &&
    typeof value.title === "string" &&
    isKind(value.kind) &&
    typeof value.source === "string" &&
    (!("sourcePage" in value) || typeof value.sourcePage === "string") &&
    typeof value.body === "string"
  );
}

/**
 * Why the server will never keep these words as they are, if it will not. An
 * empty title is not one: the note keeps the title it had until the writer
 * gives another.
 */
export function refusalFor(fields: NoteFields): string | undefined {
  if (fields.title.trim().length > titleMax) return `Keep the title under ${titleMax} characters.`;
  if (fields.source.trim().length > sourceMax) return `Keep the source under ${sourceMax} characters.`;
  if ((fields.sourcePage ?? "").trim().length > sourcePageMax) return `Keep the page under ${sourcePageMax} characters.`;
  // Counted in characters, as Postgres counts them.
  if ([...fields.body].length > bodyMax) return "Too long to keep as one note. Split it.";
  return undefined;
}

export async function saveNoteFields(supabase: Client, id: string, fields: NoteFields): Promise<NoteSaveResult> {
  if (!isUuid(id)) return { error: unexpected };
  const refusal = refusalFor(fields);
  if (refusal) return { error: refusal, refused: true };

  const title = fields.title.trim();
  const source = fields.source.trim();
  const page = fields.sourcePage?.trim();
  const { data, error } = await supabase
    .from("notes")
    .update({
      ...(title ? { title } : {}),
      kind: fields.kind,
      source: source || null,
      ...(page === undefined ? {} : { source_page: page || null }),
      body: fields.body.replace(/\r\n?/g, "\n"),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id.toLowerCase())
    .eq("in_inbox", false)
    .select("id");
  if (error) return { error: unexpected };
  // Gone: deleted here or elsewhere. Trying again would not bring it back.
  if (!data.length) return { error: goneRefusal, refused: true };
  return {};
}
