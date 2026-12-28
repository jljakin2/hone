import { currentScope } from "@/lib/kept-store";

// A tag put on or taken off a note shows at once and is saved behind it. A page
// reloaded in that moment is drawn from what the server read before the change,
// so each change is also held in this tab for a moment: the reloaded page shows
// it, and sends it again if no answer had come. Sending one twice changes nothing.

/** Longer than a page takes to load, and short, so a change made since in another tab is not covered up. */
const heldFor = 30_000;

export type TagChange = {
  key: string;
  /** Not known yet for a tag being made. */
  id?: string;
  name: string;
  on: boolean;
  at: number;
  /** The server has it. */
  done?: true;
};

const place = (noteId: string) => {
  const scope = currentScope();
  return scope && `hone:tagging:${scope}:${noteId}`;
};

const isChange = (one: unknown): one is TagChange =>
  !!one &&
  typeof one === "object" &&
  "key" in one &&
  typeof one.key === "string" &&
  "name" in one &&
  typeof one.name === "string" &&
  "on" in one &&
  typeof one.on === "boolean" &&
  "at" in one &&
  typeof one.at === "number" &&
  (!("id" in one) || typeof one.id === "string");

/** The changes made to this note's tags in the last moment, in this tab. */
export function heldTagChanges(noteId: string): TagChange[] {
  const at = place(noteId);
  if (!at) return [];
  try {
    const held: unknown = JSON.parse(window.sessionStorage.getItem(at) ?? "[]");
    return Array.isArray(held) ? held.filter(isChange).filter((one) => Date.now() - one.at < heldFor) : [];
  } catch {
    return [];
  }
}

function write(noteId: string, changes: TagChange[]) {
  const at = place(noteId);
  if (!at) return;
  try {
    if (changes.length) window.sessionStorage.setItem(at, JSON.stringify(changes));
    else window.sessionStorage.removeItem(at);
  } catch {
    // Storage full or refused: the change is still on its way to the server.
  }
}

/** Holds a change as it is sent, in place of any before it to the same tag. */
export function holdTagChange(noteId: string, change: Pick<TagChange, "id" | "name" | "on">): string {
  const key = Math.random().toString(36).slice(2);
  const same = (one: TagChange) => one.name.toLowerCase() === change.name.toLowerCase();
  write(noteId, [...heldTagChanges(noteId).filter((one) => !same(one)), { ...change, key, at: Date.now() }]);
  return key;
}

/** The server took it: it is still shown on a page drawn from before it did, and not sent again. */
export function tagChangeSaved(noteId: string, key: string, id?: string) {
  write(
    noteId,
    heldTagChanges(noteId).map((one) => (one.key === key ? { ...one, ...(id ? { id } : {}), at: Date.now(), done: true as const } : one)),
  );
}

export function dropTagChange(noteId: string, key: string) {
  write(noteId, heldTagChanges(noteId).filter((one) => one.key !== key));
}

/** A tag deleted in this tab, or merged into another, comes back on no note it was just put on. */
export function forgetTag(tag: { id: string; name: string }) {
  const start = place("");
  if (!start) return;
  try {
    const notes = Object.keys(window.sessionStorage).flatMap((key) => (key.startsWith(start) ? [key.slice(start.length)] : []));
    for (const noteId of notes) {
      const other = (one: TagChange) => (one.id === undefined ? one.name.toLowerCase() !== tag.name.toLowerCase() : one.id !== tag.id);
      write(noteId, heldTagChanges(noteId).filter(other));
    }
  } catch {
    // No storage, so nothing is held.
  }
}
