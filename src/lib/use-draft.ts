"use client";

import { useEffect, useState } from "react";

import { currentScope, onScope } from "@/lib/kept-store";

// Words typed in a field that has no row on the server yet: a new idea before
// Enter, another try at a sentence before it is added, a new essay's claim
// before it is started. They are kept in this browser at every key, under the
// writer signed in, and put back when the field is next shown. Signing out
// forgets them with everything else kept (lib/kept-store.ts).

export const draftPrefix = "hone:draft:";

function slot(name: string): string | null {
  const scope = currentScope();
  return scope ? `${draftPrefix}${scope}:${name}` : null;
}

function read(name: string): string {
  try {
    const key = slot(name);
    return (key && window.localStorage.getItem(key)) || "";
  } catch {
    return "";
  }
}

function write(name: string, words: string) {
  try {
    const key = slot(name);
    if (!key) return;
    if (words) window.localStorage.setItem(key, words);
    else window.localStorage.removeItem(key);
  } catch {
    // Storage full or refused: the words are still in the field.
  }
}

/** A field's words, kept on this device until the writer sends or clears them. */
export function useDraft(name: string): [string, (words: string) => void] {
  const [words, setWords] = useState("");

  useEffect(() => {
    // Only into a field the writer has not typed in yet.
    const restore = () => setWords((typed) => typed || read(name));
    restore();
    return onScope(restore);
  }, [name]);

  return [
    words,
    (next) => {
      setWords(next);
      write(name, next);
    },
  ];
}
