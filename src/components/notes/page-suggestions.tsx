"use client";

import { useState } from "react";

import { useRoomBeside, usePanel } from "@/components/shell/side-panel";
import { linkNotes, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";

import { SuggestedLinks } from "./suggested-links";

/**
 * Under the words of a note opened from "Not linked yet", on a phone or in a
 * narrow window: its suggestions, where the details open on arrival would
 * cover the note. They step aside while the details, which have them too, are open.
 */
export function PageSuggestions({ noteId, thing, linked }: { noteId: string; thing: Thing; linked: StoneNote[] }) {
  const room = useRoomBeside();
  const panelOpen = usePanel() !== null;
  const [error, setError] = useState<string>();

  async function add(otherId: string) {
    setError(undefined);
    const result = await linkNotes(noteId, otherId).catch((): LinkResult => ({ error: "That didn't save. Try again." }));
    setError(result.error);
    return !result.error;
  }

  if (room || panelOpen) return null;
  return (
    <div className="mt-step-6 border-t pt-step-4">
      <SuggestedLinks
        inPage
        arrived
        noteId={noteId}
        thing={thing}
        linked={linked}
        savedLinks={linked.length}
        onAdd={({ id }) => add(id)}
      />
      {error && (
        <p role="alert" className="text-sm text-pretty text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
