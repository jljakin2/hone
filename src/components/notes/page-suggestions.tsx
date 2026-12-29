"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useOpensHere, usePanel } from "@/components/shell/side-panel";
import { showStatus, type Status } from "@/components/shell/bar-status";
import { onScreen, sendTo } from "@/lib/motion";
import { leaveUnlinked, linkNotes, putBackUnlinked, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import { fromNotLinked, notLinked } from "@/lib/notes/note-input";
import type { StoneNote } from "@/lib/notes/stones";

import { goOnTo } from "./step-through";
import { SuggestAsIGo, useSuggestAsIGo } from "./suggest-as-i-go";
import { SuggestedLinks } from "./suggested-links";

let quiet: ReturnType<typeof setTimeout>;

function say(status: Status) {
  clearTimeout(quiet);
  showStatus(status);
  quiet = setTimeout(() => showStatus((now) => (now === status ? null : now)), 6000);
}

/**
 * Says in the bar, as the list does, that a note was left unlinked. It is said
 * over the next note, whose page is not this one's, so it is kept here and not
 * by either. Its Undo opens the note again, if the writer is still going through them.
 */
function sayLeft(noteId: string, open: (noteId: string) => void) {
  async function undo() {
    showStatus(null);
    const { error } = await putBackUnlinked(noteId).catch((): LinkResult => ({ error: "That didn't save. Try again." }));
    if (error) say({ message: error, tone: "error" });
    else if (new URLSearchParams(window.location.search).get("from") === notLinked.from) open(noteId);
  }
  say({ message: "Left unlinked.", undo: () => void undo() });
}

/**
 * Under the words of a note opened from "Not linked yet", where its details do
 * not open with it: on a phone, in a narrow window, or once the writer has
 * closed them. They step aside while the details, which have them too, are open.
 */
export function PageSuggestions({ noteId, thing, linked }: { noteId: string; thing: Thing; linked: StoneNote[] }) {
  const opensHere = useOpensHere("note");
  const panelOpen = usePanel() !== null;
  const asIGo = useSuggestAsIGo();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [leaving, startLeaving] = useTransition();

  async function add({ id, title }: StoneNote) {
    setError(undefined);
    // The links are in the details, which are closed here: it goes to the button that opens them.
    sendTo(title, () => onScreen("[data-details-toggle]"));
    const result = await linkNotes(noteId, id).catch((): LinkResult => ({ error: "That didn't save. Try again." }));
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
      else {
        sayLeft(noteId, (id) => router.replace(fromNotLinked(id)));
        router.replace(to);
      }
    });
  }

  if (opensHere || panelOpen) return null;
  return (
    <div className="mt-step-6 border-t pt-step-4">
      <SuggestedLinks
        inPage
        asked={asIGo}
        waits
        noteId={noteId}
        thing={thing}
        linked={linked}
        onAdd={add}
      />
      <div className="mt-step-3 flex flex-wrap items-center justify-between gap-step-3">
        {!linked.length && (
          <Button variant="outline" size="sm" disabled={leaving} onClick={leave} className="max-md:h-11">
            Leave unlinked
          </Button>
        )}
        <SuggestAsIGo className="min-h-touch" />
      </div>
      {error && (
        <p role="alert" className="text-sm text-pretty text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
