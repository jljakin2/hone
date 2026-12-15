import { isKind, type Kind } from "./kinds";

export type NoteInput = {
  title: string;
  kind: Kind | null;
  source: string | null;
  body: string;
};

export type ParsedNote = { ok: true; note: NoteInput } | { ok: false; error: string };

export const titleMax = 300;
export const sourceMax = 2000;
export const bodyMax = 100_000;
export const tagNameMax = 60;

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Reads the note form. The body is kept as typed: it is the writer's Markdown. */
export function parseNoteForm(formData: FormData): ParsedNote {
  const title = text(formData, "title").trim();
  const rawKind = text(formData, "kind");
  const source = text(formData, "source").trim();
  // Browsers send a textarea's line breaks as CRLF. The note keeps plain LF.
  const body = text(formData, "body").replace(/\r\n?/g, "\n");

  if (!title) return { ok: false, error: "Give the note a title." };
  if (title.length > titleMax) return { ok: false, error: `Keep the title under ${titleMax} characters.` };
  if (rawKind && !isKind(rawKind)) return { ok: false, error: "Pick one of the kinds." };
  if (source.length > sourceMax) return { ok: false, error: `Keep the source under ${sourceMax} characters.` };
  // Counted in characters, as Postgres counts them, not UTF-16 units.
  const bodyLength = [...body].length;
  if (bodyLength > bodyMax) {
    const count = (n: number) => n.toLocaleString("en-GB");
    return { ok: false, error: `Keep the body under ${count(bodyMax)} characters. It has ${count(bodyLength)}.` };
  }

  return {
    ok: true,
    note: { title, kind: isKind(rawKind) ? rawKind : null, source: source || null, body },
  };
}

export function parseTagName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (!name || name.length > tagNameMax) return null;
  return name;
}

/** One search term or filter value from the URL. */
export function param(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = first?.trim();
  return trimmed ? trimmed : undefined;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}

/**
 * An ilike pattern for titles holding the typed words. PostgREST reads * as %,
 * with no escape for it, so a typed * stands for any one character instead.
 */
export function titlePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`;
}
