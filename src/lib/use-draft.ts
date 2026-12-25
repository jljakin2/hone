"use client";

import { useEffect, useState } from "react";

import { currentScope, onScope, page } from "@/lib/kept-store";
import { addSaveSource, saveChanged } from "@/lib/save-state";

// Words typed in a field that has no row on the server yet: a new idea before
// Enter, another try at a sentence before it is added, a new essay's claim
// before it is started. They are kept in this browser at every key, under the
// writer signed in, and put back when the field is next shown. Signing out
// leaves them there for that writer, as it does everything kept
// (lib/kept-store.ts). As there, each open page keeps under its own key, and
// takes up what a page that is gone left behind.

export const draftPrefix = "hone:draft:";

// The fields on the page that hold words now, and whether this browser could keep them.
const held = new Map<string, boolean>();
addSaveSource(() => ({
  sending: 0,
  waiting: 0,
  // Words this browser could not keep are lost if the page is left: the app says so and asks first.
  unkept: [...held.values()].filter((kept) => !kept).length,
  refused: [],
  aside: [],
  drafts: held.size,
}));

function hold(name: string, kept: boolean | null) {
  if (kept === null) held.delete(name);
  else held.set(name, kept);
  saveChanged();
}

function slot(name: string): string | null {
  const scope = currentScope();
  return scope ? `${draftPrefix}${scope}:${name}` : null;
}

// Words another page left in a field, taken up by this page: where they sit, and what they were.
const taken = new Map<string, { key: string; words: string }>();

/** Lets go of words taken up from another page, unless that page has written more since. */
function release(name: string) {
  const from = taken.get(name);
  taken.delete(name);
  if (from && window.localStorage.getItem(from.key) === from.words) window.localStorage.removeItem(from.key);
}

function read(name: string): string {
  try {
    const key = slot(name);
    if (!key) return "";
    const store = window.localStorage;
    const own = store.getItem(`${key}~${page}`);
    if (own) return own;
    for (let i = 0; i < store.length; i++) {
      const other = store.key(i);
      const words = other && (other === key || other.startsWith(`${key}~`)) ? store.getItem(other) : null;
      if (!other || !words) continue;
      taken.set(name, { key: other, words });
      return words;
    }
    return "";
  } catch {
    return "";
  }
}

/** Keeps the words, or forgets the field once it is empty: false if this browser would not keep them. */
function write(name: string, words: string): boolean {
  try {
    const key = slot(name);
    if (!key) return false;
    if (words) window.localStorage.setItem(`${key}~${page}`, words);
    else window.localStorage.removeItem(`${key}~${page}`);
    // The words taken up were in the field when these were typed: these replace them.
    release(name);
    return true;
  } catch {
    // Storage full or refused: the words are still in the field.
    return false;
  }
}

/** A field's words, kept on this device until the writer sends or clears them. */
export function useDraft(name: string): [string, (words: string) => void] {
  const [words, setWords] = useState("");

  useEffect(() => {
    // Only into a field the writer has not typed in yet.
    const restore = () => {
      const kept = read(name);
      if (!kept) return;
      setWords((typed) => typed || kept);
      if (!held.has(name)) hold(name, true);
    };
    restore();
    const stop = onScope(restore);
    return () => {
      stop();
      // Off the page, the field's words are no longer what the page says is unsent.
      hold(name, null);
    };
  }, [name]);

  return [
    words,
    (next) => {
      setWords(next);
      const kept = write(name, next);
      hold(name, next ? kept : null);
    },
  ];
}
