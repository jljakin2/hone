"use client";

import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { findNotes } from "@/lib/pieces/actions";
import type { FoundNote } from "@/lib/pieces/queries";

import { FoundPrimitive, moveThroughRows } from "./found-primitive";
import { noteFromPiece } from "./gathered-notes";

type Found = { query: string; notes: FoundNote[]; failed?: boolean };

const searchDelay = 150;

/**
 * Opens one of the writer's primitives from an essay, in case one sparked it:
 * a field, and under it the primitives whose titles hold what is typed, each
 * a link that opens with the way back to the essay. Nothing is listed until
 * the writer types.
 */
export function OpenPrimitive({
  pieceId,
  open,
  onOpenChange,
}: {
  pieceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found>({ query: "", notes: [] });
  const listId = useId();

  const typed = query.trim();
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

  const notes = typed && found.query === typed ? found.notes : [];
  const says = !typed
    ? "Type a few words of a primitive’s title. It opens with the way back here."
    : found.query !== typed
      ? "Searching…"
      : found.failed
        ? "The search didn’t work. Try again."
        : notes.length
          ? ""
          : "No primitives match.";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
    >
      <DialogContent variant="palette" showCloseButton={false}>
        <div className="contents" onKeyDown={moveThroughRows}>
          <div className="flex items-center gap-step-2 border-b md:px-step-4">
            <DialogTitle className="sr-only">Open a primitive</DialogTitle>
            <DialogDescription className="sr-only">Search your primitives by title and open one.</DialogDescription>
            <SearchIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <Input
              type="search"
              variant="finder"
              autoFocus
              aria-label="Open a primitive"
              aria-controls={listId}
              placeholder="Open a primitive"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter opens the first one found.
                if (event.key === "Enter") document.querySelector<HTMLElement>(`#${CSS.escape(listId)} a`)?.click();
              }}
            />
          </div>
          <div className="flex min-h-0 flex-col overflow-y-auto overscroll-contain py-step-2 md:px-step-2">
            <ul id={listId} aria-label="Primitives found">
              {notes.map((note) => (
                <li key={note.id}>
                  <Link
                    data-finder-row=""
                    href={noteFromPiece(note.id, pieceId)}
                    className={buttonVariants({ variant: "option", size: "found" })}
                    onClick={() => onOpenChange(false)}
                  >
                    <FoundPrimitive note={note} />
                  </Link>
                </li>
              ))}
            </ul>
            <p aria-live="polite" className="px-step-2 py-step-2 text-ui text-muted-foreground text-pretty empty:hidden">
              {says}
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
