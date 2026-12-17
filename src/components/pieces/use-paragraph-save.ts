"use client";

import { useEffect, useRef, useState } from "react";

import type { Paragraph } from "@/lib/pieces/sentences";
import { type ParagraphPlace, saveParagraph } from "@/lib/pieces/write-actions";

import { holdLeaving, persist } from "./attempt";

export type SaveStatus = "idle" | "saving" | "retrying" | "saved" | "failed" | "stale";

// How long typing pauses before the paragraph is saved.
export const typingPause = 800;

/**
 * Saves a paragraph whole, a moment after the writer stops typing, or at once.
 * One save is sent at a time; a change made meanwhile follows it. Until the
 * last change is saved, leaving the page asks first. A save that does not
 * reach the server is sent again on its own, with backoff. One the server
 * answers with an error keeps the words and says why; the next change, or Try
 * again, sends them. If the paragraph was saved from another page since this
 * one loaded, nothing more is sent: the writer reloads to see it.
 */
export function useParagraphSave(pieceId: string, place: ParagraphPlace, revision: number) {
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string>();
  const seen = useRef(revision);
  const latest = useRef<Paragraph | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sending = useRef(false);
  const release = useRef<(() => void) | null>(null);
  const stale = useRef(false);

  async function flush() {
    clearTimeout(timer.current);
    const next = latest.current;
    if (sending.current || !next || stale.current) return;
    latest.current = null;
    sending.current = true;
    setStatus("saving");
    const result = await persist(
      () => saveParagraph(pieceId, place, next, seen.current),
      (retrying) => setStatus(retrying ? "retrying" : "saving"),
    );
    sending.current = false;
    if (result.error) {
      // The newest words wait for the next try, which sends them whole.
      latest.current ??= next;
      setError(result.error);
      if ("stale" in result && result.stale) {
        stale.current = true;
        release.current?.();
        release.current = null;
        setStatus("stale");
      } else {
        setStatus("failed");
      }
      return;
    }
    if ("revision" in result && result.revision !== undefined) seen.current = result.revision;
    if (latest.current) return flush();
    release.current?.();
    release.current = null;
    setStatus("saved");
  }

  // Leaving by a link in the app saves what was typed in the last moment, and stops asking first.
  const flushOnLeave = useRef(flush);
  useEffect(() => {
    flushOnLeave.current = flush;
  });
  useEffect(
    () => () => {
      void flushOnLeave.current();
      release.current?.();
      release.current = null;
    },
    [],
  );

  /** Saves this state of the paragraph: after a pause in typing, or now. */
  function save(paragraph: Paragraph, now = false) {
    latest.current = paragraph;
    if (stale.current) return;
    release.current ??= holdLeaving();
    clearTimeout(timer.current);
    if (now) void flush();
    else timer.current = setTimeout(flush, typingPause);
  }

  return { status, error, save, flush };
}
