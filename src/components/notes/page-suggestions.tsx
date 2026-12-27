"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useRoomBeside, usePanel } from "@/components/shell/side-panel";
import { leaveUnlinked, linkNotes, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";

import { goOnTo } from "./step-through";
import { SuggestedLinks } from "./suggested-links";

/**
 * Under the words of a note opened from "Not linked yet", on a phone or in a
 * narrow window: its suggestions, where the details open on arrival would
 * cover the note. They step aside while the details, which have them too, are open.
 */
export function PageSuggestions({ noteId, thing, linked }: { noteId: string; thing: Thing; linked: StoneNote[] }) {
  const room = useRoomBeside();
  const panelOpen = usePanel() !== null;
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [leaving, startLeaving] = useTransition();

  async function add(otherId: string) {
    setError(undefined);
    const result = await linkNotes(noteId, otherId).catch((): LinkResult => ({ error: "That didn't save. Try again." }));
    setError(result.error);
    return !result.error;
  }

  function leave() {
    setError(undefined);
    // Read first: once it is saved, this note's arrows have changed.
    const to = goOnTo();
    startLeaving(async () => {
      const result = await leaveUnlinked(noteId).catch((): LinkResult => ({ error: "That didn't save. Try again." }));
      if (result.error) setError(result.error);
      else router.replace(to);
    });
  }

  if (room || panelOpen) return null;
  return (
    <div className="mt-step-6 border-t pt-step-4">
      <SuggestedLinks
        inPage
        asked
        noteId={noteId}
        thing={thing}
        linked={linked}
        onAdd={({ id }) => add(id)}
      />
      {!linked.length && (
        <Button variant="outline" size="sm" disabled={leaving} onClick={leave} className="mt-step-3 max-md:h-11">
          Leave unlinked
        </Button>
      )}
      {error && (
        <p role="alert" className="text-sm text-pretty text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
