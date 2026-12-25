import type { Client } from "@/lib/supabase/signed-in";

import { isShape } from "@/lib/vault/scaffold";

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
  /**
   * Of the kind and the source, the ones the writer set on this page. The
   * others are left as the server has them, which a re-sort may have changed
   * since the page opened. Words kept before this was said send both.
   */
  setHere?: ("kind" | "source")[];
  /** For a note from a vault: which of its text's lines are the vault's own, as its page read them (`shapeOf`). Kept with the note. */
  scaffold?: string;
};

export type NoteSaveResult = { error?: string; refused?: true };

const unexpected = "Not saved yet.";
const checkViolation = "23514";

/** Said when the note was deleted while its words were on their way. */
export const goneRefusal = "This was deleted, so these words were not kept.";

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
    typeof value.body === "string" &&
    (!("setHere" in value) || Array.isArray(value.setHere)) &&
    (!("scaffold" in value) || isShape(value.scaffold))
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
  if ([...fields.body].length > bodyMax) return "Too long to save. Split it in two.";
  return undefined;
}

export async function saveNoteFields(supabase: Client, id: string, fields: NoteFields): Promise<NoteSaveResult> {
  if (!isUuid(id)) return { error: unexpected };
  const refusal = refusalFor(fields);
  if (refusal) return { error: refusal, refused: true };

  const title = fields.title.trim();
  const source = fields.source.trim();
  const page = fields.sourcePage?.trim();
  const sets = (field: "kind" | "source") => !fields.setHere || fields.setHere.includes(field);
  const words = {
    ...(title ? { title } : {}),
    ...(sets("source") ? { source: source || null } : {}),
    ...(page === undefined ? {} : { source_page: page || null }),
    body: fields.body.replace(/\r\n?/g, "\n"),
    ...(fields.scaffold === undefined ? {} : { scaffold: fields.scaffold }),
    updated_at: new Date().toISOString(),
  };
  const saved = await supabase
    .from("notes")
    .update({ ...words, ...(sets("kind") ? { kind: fields.kind } : {}) })
    .eq("id", id.toLowerCase())
    .eq("in_inbox", false)
    .select("id");
  // A re-sort may have made it a source or put it in the inbox, where the kind
  // this page knew no longer fits. The words are still the writer's.
  const moved = saved.error ? saved.error.code === checkViolation : !saved.data.length;
  if (saved.error && !moved) return { error: unexpected };
  if (!moved) return {};
  const { data, error } = await supabase.from("notes").update(words).eq("id", id.toLowerCase()).select("id");
  if (error) return { error: unexpected };
  // Gone: deleted here or elsewhere. Trying again would not bring it back.
  if (!data.length) return { error: goneRefusal, refused: true };
  return {};
}
