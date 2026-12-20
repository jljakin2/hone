"use client";

import { useEffect, useRef, useState } from "react";

import type { Paragraph } from "@/lib/pieces/sentences";
import { type ParagraphPlace, saveParagraph } from "@/lib/pieces/write-actions";
import { saveBeforeLeaving } from "@/lib/save-before-leaving";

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
  // The saves being sent, until the newest words have landed or failed.
  const sending = useRef<Promise<void> | null>(null);
  const retrying = useRef(false);
  const release = useRef<(() => void) | null>(null);
  const stale = useRef(false);

  async function sendAll() {
    if (!latest.current || stale.current) return;
    for (let next: Paragraph | null = latest.current; next && !stale.current; next = latest.current) {
      const sent: Paragraph = next;
      latest.current = null;
      setStatus("saving");
      const result = await persist(
        () => saveParagraph(pieceId, place, sent, seen.current),
        (now) => {
          retrying.current = now;
          setStatus(now ? "retrying" : "saving");
        },
      );
      if (result.error) {
        // The newest words wait for the next try, which sends them whole.
        latest.current ??= sent;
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
    }
    if (stale.current) return;
    release.current?.();
    release.current = null;
    setStatus("saved");
  }

  /** Sends what is waiting now; resolves once the newest words have landed or failed. */
  function flush(): Promise<void> {
    clearTimeout(timer.current);
    sending.current ??= sendAll().finally(() => (sending.current = null));
    return sending.current;
  }

  // Leaving by a link in the app saves what was typed in the last moment, and stops asking first.
  const flushOnLeave = useRef(flush);
  useEffect(() => {
    flushOnLeave.current = flush;
  });
  useEffect(() => {
    // Back or forward by key waits for the words to land, and stays if they fail or are being tried again.
    const stopSaving = saveBeforeLeaving(async () => {
      if (retrying.current) return false;
      await flushOnLeave.current();
      return !latest.current && !stale.current;
    });
    return () => {
      stopSaving();
      void flushOnLeave.current();
      release.current?.();
      release.current = null;
    };
  }, []);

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
