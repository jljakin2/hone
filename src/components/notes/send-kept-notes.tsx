"use client";

import { useEffect } from "react";

import { sendKeptNotes } from "./note-store";

/**
 * Sends note edits this browser kept but never sent, as when a tab was closed
 * or the connection lost, from whichever page the writer opens next. The
 * frame's CaptureScope has opened the writer's scope by the time this runs.
 */
export function SendKeptNotes({ scope }: { scope: string }) {
  useEffect(() => {
    sendKeptNotes();
  }, [scope]);
  return null;
}
