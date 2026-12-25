"use client";

import { LinkIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useOptimistic, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { InputGroupAddon } from "@/components/ui/input-group";
import { findNotesToLink, linkNotes, unlinkNotes, type LinkResult } from "@/lib/notes/actions";
import type { StoneNote } from "@/lib/notes/stones";

type Change = { add: StoneNote } | { remove: string };

type Search = { query: string; notes: StoneNote[]; failed?: boolean };

function applyChange(linked: StoneNote[], change: Change) {
  if ("add" in change) return linked.some((note) => note.id === change.add.id) ? linked : [change.add, ...linked];
  return linked.filter((note) => note.id !== change.remove);
}

const searchDelay = 150;

/**
 * Under the note: the notes linked so far, then "Link a primitive…", which finds
 * the writer's own notes as they type, untitled captures by their first line.
 * Picking one links it, and it shows at once. A link comes off only through
 * its own Unlink button.
 */
export function TieItBack({ noteId, linked }: { noteId: string; linked: StoneNote[] }) {
  const [shown, change] = useOptimistic(linked, applyChange);
  const [query, setQuery] = useState("");
  // The last search that came back, and what it was for.
  const [found, setFound] = useState<Search>({ query: "", notes: [] });
  const [error, setError] = useState<string>();
  const [, startTransition] = useTransition();
  const headingId = useId();
  const errorId = useId();

  const typed = query.trim();
  const results = found.query === typed ? found.notes : [];
  useEffect(() => {
    if (!typed) return;
    let current = true;
    const timer = setTimeout(async () => {
      const search = await findNotesToLink(noteId, typed).then(
        ({ notes }) => ({ query: typed, notes }),
        () => ({ query: typed, notes: [], failed: true }),
      );
      if (current) setFound(search);
    }, searchDelay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [noteId, typed]);

  function emptyText() {
    if (!typed) return "Type a few words of a primitive.";
    if (found.query !== typed) return "Searching…";
    return found.failed ? "The search didn't work. Try again." : "No other primitives match.";
  }

  function save(step: Change, action: () => Promise<LinkResult>) {
    setError(undefined);
    startTransition(async () => {
      change(step);
      // A link that never reached the server (offline, a dropped connection) is said like any other that failed.
      const result = await action().catch((): LinkResult => ({ error: "That link didn't save. Try again." }));
      if (result.error) setError(result.error);
    });
  }

  // The field never holds a value, so Escape, Backspace and leaving it have
  // nothing to clear.
  function onPick(note: StoneNote | null) {
    if (!note) return;
    setQuery("");
    save({ add: note }, () => linkNotes(noteId, note.id));
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 border-t pt-6">
      <h2 id={headingId} className="text-sm font-medium">
        Tie it back
      </h2>
      {shown.length > 0 && (
        <ul aria-label="Linked primitives" className="flex flex-col gap-px">
          {shown.map((note) => (
            <li key={note.id} className="group flex items-center gap-1 rounded-md hover:bg-accent">
              <Link
                href={`/notes/${note.id}`}
                className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {note.title}
              </Link>
              <Button
                variant="muted"
                size="icon-xs"
                aria-label={`Unlink ${note.title}`}
                onClick={() => save({ remove: note.id }, () => unlinkNotes(noteId, note.id))}
                className="me-1"
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-1.5">
        <Combobox
          items={results}
          filter={null}
          value={null}
          onValueChange={onPick}
          inputValue={query}
          // Only typing changes the words; picking a note does not put its title in the field.
          onInputValueChange={(next, { reason }) => {
            if (reason === "input-change" || reason === "input-clear") setQuery(next);
          }}
          itemToStringLabel={(note: StoneNote) => note.title}
          isItemEqualToValue={(a: StoneNote, b: StoneNote) => a.id === b.id}
        >
          <ComboboxInput
            aria-label="Link a primitive"
            placeholder="Link a primitive…"
            showTrigger={false}
            variant="quiet"
            aria-describedby={error ? errorId : undefined}
            className="-ms-2 w-full"
          >
            <InputGroupAddon>
              <LinkIcon />
            </InputGroupAddon>
          </ComboboxInput>
          <ComboboxContent>
            <ComboboxEmpty>
              {emptyText()}
            </ComboboxEmpty>
            <ComboboxList>
              {(note: StoneNote) => (
                <ComboboxItem key={note.id} value={note}>
                  <span className="truncate">{note.title}</span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        {error && (
          <p id={errorId} role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
