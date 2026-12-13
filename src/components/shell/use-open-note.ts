"use client";

import { useState } from "react";

import { sampleNotes } from "@/lib/sample-notes";

/**
 * Which sample note is open, and which pane a phone shows. Desktop shows both
 * panes whatever `view` says; a phone shows the list or the note.
 */
export function useOpenNote() {
  const [openId, setOpenId] = useState(sampleNotes[0].id);
  const [view, setView] = useState<"list" | "note">("list");

  const note = sampleNotes.find((n) => n.id === openId) ?? sampleNotes[0];

  return {
    note,
    view,
    open(id: string) {
      setOpenId(id);
      setView("note");
    },
    back() {
      setView("list");
    },
  };
}
