import { parseTagName, tagNameMax } from "@/lib/notes/note-input";

/** Why a typed name cannot be a tag's name, or null when it can. */
export function nameProblem(raw: string): string | null {
  if (parseTagName(raw)) return null;
  return raw.trim() ? `A tag’s name can be ${tagNameMax} characters at most.` : "Give the tag a name.";
}
