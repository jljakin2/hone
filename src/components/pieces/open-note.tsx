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
import type { StoneNote } from "@/lib/notes/stones";
import { findNotes } from "@/lib/pieces/actions";

import { noteFromPiece } from "./gathered-notes";

type Search = { query: string; notes: StoneNote[]; failed?: boolean };

const searchDelay = 150;

/**
 * Finds one of the writer's notes by title and opens it, in case a note
 * sparked the piece. Nothing is listed until the writer types.
 */
export function OpenNote({ pieceId }: { pieceId: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Search>({ query: "", notes: [] });
  const fieldId = useId();

  const typed = query.trim();
  const results = found.query === typed ? found.notes : [];
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      const search = await findNotes(typed).then(
        ({ notes }) => ({ query: typed, notes }),
        () => ({ query: typed, notes: [], failed: true }),
      );
      if (current) setFound(search);
    }, searchDelay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [typed]);

  function emptyText() {
    if (!typed) return "Type a few words of a note's title.";
    if (found.query !== typed) return "Searching…";
    return found.failed ? "The search didn't work. Try again." : "No notes match.";
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm text-muted-foreground">
        Open a note
      </label>
      <Combobox
        items={results}
        filter={null}
        value={null}
        onValueChange={(note: StoneNote | null) => {
          if (note) router.push(noteFromPiece(note.id, pieceId));
        }}
        inputValue={query}
        onInputValueChange={(next, { reason }) => {
          if (reason === "input-change" || reason === "input-clear") setQuery(next);
        }}
        itemToStringLabel={(note: StoneNote) => note.title}
        isItemEqualToValue={(a: StoneNote, b: StoneNote) => a.id === b.id}
      >
        <ComboboxInput id={fieldId} placeholder="Search your notes" showTrigger={false} className="w-full" />
        <ComboboxContent>
          <ComboboxEmpty>{emptyText()}</ComboboxEmpty>
          <ComboboxList>
            {(note: StoneNote) => (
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
