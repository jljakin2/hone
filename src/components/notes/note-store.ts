import { keptStore, type SaveResult } from "@/lib/kept-store";
import { goneRefusal, isNoteFields, type NoteFields, noteToken } from "@/lib/notes/note-save";

// Saving a filed note from the page, through the kept store the inbox uses
// (lib/kept-store.ts): every change is kept in this browser at once and sent
// behind it, and a note's kept words are put back when it opens and sent from
// any page when the app opens. Each save says which copies of the note this
// device has seen, so words changed somewhere else are never overwritten:
// this device's are set aside for the writer to put back or let go.

// Browsers send a request made as the page closes only if it is under 64 KiB.
const keepaliveMost = 60_000;

async function send(writer: string, id: string, fields: NoteFields): Promise<SaveResult<NoteFields>> {
  const payload = JSON.stringify({ writer, id, fields });
  const response = await fetch("/note-save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: payload,
    keepalive: new TextEncoder().encode(payload).length < keepaliveMost,
  });
  // A refusal the server explains comes with its reason; any other failure is tried again.
  if (!response.ok && response.status !== 400 && response.status !== 403) return { error: "Not saved yet." };
  const result: unknown = await response.json();
  if (!result || typeof result !== "object") return { error: "Not saved yet." };
  return {
    ...("error" in result && typeof result.error === "string" ? { error: result.error } : {}),
    ...("refused" in result && result.refused === true ? { refused: true as const } : {}),
    ...("token" in result && typeof result.token === "string" ? { token: result.token } : {}),
    ...("conflict" in result && result.conflict === true ? { conflict: true as const } : {}),
    ...("current" in result && isNoteFields(result.current) ? { current: result.current } : {}),
  };
}

export const noteStore = keptStore<NoteFields>({
  prefix: "hone:note:",
  send,
  isValue: isNoteFields,
  tokenOf: (fields) => noteToken(fields.title, fields.body),
  where: (id) => `/notes/${id}`,
});

// Notes open on a page in this tab, which show their own kept words.
const open = new Set<string>();

/** Marks a note as open on this page until the returned function is called. */
export function openNote(id: string): () => void {
  open.add(id);
  return () => open.delete(id);
}

/**
 * Sends every note edit this writer left unsent in this browser, once. Words
 * the server refused for good wait for the writer to change them on the note's
 * page. Words for a note that has gone, with no page showing them, are let go.
 */
export function sendKeptNotes() {
  for (const { id, value } of noteStore.kept()) {
    if (noteStore.refusalOf(id)) continue;
    void noteStore.save(id, value).then((result) => {
      if (result.error === goneRefusal && !open.has(id)) noteStore.stop(id);
    });
  }
}
