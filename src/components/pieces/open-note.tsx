"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { findNotes } from "@/lib/pieces/actions";
import type { GatheredNote } from "@/lib/pieces/queries";

import { noteFromPiece } from "./gathered-notes";

type Search = { query: string; notes: GatheredNote[]; leftOut?: boolean; failed?: boolean };

const searchDelay = 150;

/**
 * Finds one of the writer's notes by title and opens it, in case a note
 * sparked the piece. Nothing is listed until the writer types.
 */
export function OpenNote({ pieceId }: { pieceId: string }) {
  const router = useRouter();
  return <NoteSearch label="Open a primitive" onPick={(note) => router.push(noteFromPiece(note.id, pieceId))} />;
}

type NoteSearchProps = {
  label: string;
  onPick: (note: GatheredNote) => void;
  /** Notes not to list, with what to say when they were all that matched. */
  leaveOut?: { ids: Set<string>; reason: string };
};

/** Searches the writer's own note titles as they type. Nothing is listed until then. */
export function NoteSearch({ label, onPick, leaveOut }: NoteSearchProps) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Search>({ query: "", notes: [] });
  const fieldId = useId();

  const typed = query.trim();
  const matched = found.query === typed ? found.notes : [];
  const results = leaveOut ? matched.filter((note) => !leaveOut.ids.has(note.id)) : matched;
  // The server leaves these out before it cuts the list short, and searches
  // again when they change so the list fills back up.
  const leaveOutKey = leaveOut ? [...leaveOut.ids].sort().join(" ") : "";
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      const search = await findNotes(typed, leaveOutKey ? leaveOutKey.split(" ") : []).then(
        ({ notes, leftOut }) => ({ query: typed, notes, leftOut }),
        () => ({ query: typed, notes: [], failed: true }),
      );
      if (current) setFound(search);
    }, searchDelay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [typed, leaveOutKey]);

  function emptyText() {
    if (!typed) return "Type a few words of a primitive's title.";
    if (found.query !== typed) return "Searching…";
    if (found.failed) return "The search didn't work. Try again.";
    return (matched.length || found.leftOut) && leaveOut ? leaveOut.reason : "No primitives match.";
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm text-muted-foreground">
        {label}
      </label>
      <Combobox
        items={results}
        filter={null}
        value={null}
        onValueChange={(note: GatheredNote | null) => {
          if (note) onPick(note);
        }}
        inputValue={query}
        onInputValueChange={(next, { reason }) => {
          if (reason === "input-change" || reason === "input-clear") setQuery(next);
        }}
        itemToStringLabel={(note: GatheredNote) => note.title}
        isItemEqualToValue={(a: GatheredNote, b: GatheredNote) => a.id === b.id}
      >
        <ComboboxInput id={fieldId} placeholder="Search your primitives" showTrigger={false} className="w-full" />
        <ComboboxContent>
          <ComboboxEmpty>{emptyText()}</ComboboxEmpty>
          <ComboboxList>
            {(note: GatheredNote) => (
              <ComboboxItem key={note.id} value={note}>
                <span className="truncate">{note.title}</span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
