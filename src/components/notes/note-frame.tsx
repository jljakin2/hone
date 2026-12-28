"use client";

import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import { kindLabels } from "@/lib/notes/kinds";
import { isNoteFields } from "@/lib/notes/note-save";
import { sourceLine } from "@/lib/notes/source";
import { cn } from "@/lib/utils";
import { splitScaffold } from "@/lib/vault/scaffold";

import { NotePageFrame } from "./note-page";
import { noteStore } from "./note-store";

// The kept copy of a note, as stored, so the snapshot is stable.
function keptCopy(id: string | undefined): string | null {
  const found = noteStore.kept().find((kept) => kept.id === id?.toLowerCase());
  return found ? JSON.stringify(found.value) : null;
}

const nothing = () => () => {};

/**
 * The note page's frame, on screen before the note arrives: the reading
 * column, the title's place and the line under it, laid out as the note will
 * be, in quiet bars where its line, tags and words will be, so nothing moves
 * when it lands. If this browser kept a copy of the note,
 * that copy shows at once, its words without the vault's own lines. Nothing
 * pulses.
 */
export function NoteFrame() {
  // The note being opened, which the address bar may not show yet.
  const { id } = useParams<{ id: string }>();
  // The server cannot see this browser's copy, so it draws the empty frame.
  const raw = useSyncExternalStore(nothing, () => keptCopy(id), () => null);
  const parsed: unknown = raw ? JSON.parse(raw) : null;
  const kept = isNoteFields(parsed) ? parsed : null;
  const source = kept ? sourceLine(kept.source, kept.sourcePage) : "";

  return (
    <NotePageFrame>
      {kept?.title ? (
        <h1 className="text-(length:--title-size) leading-[1.15] font-semibold tracking-tight text-balance wrap-anywhere">{kept.title}</h1>
      ) : (
        <div data-note-frame-title aria-hidden="true" className="h-[calc(var(--title-size)*1.15)] w-2/3 rounded-md bg-muted" />
      )}
      <p className="mt-3 flex h-7 items-center gap-x-step-3 text-sm text-muted-foreground md:mt-4">
        {!kept && <span aria-hidden="true" className="h-3 w-56 rounded-sm bg-muted" />}
        {kept && (
          <>
            <span>{kindLabels[kept.kind]}</span>
            {source && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{source}</span>
              </>
            )}
          </>
        )}
      </p>
      {/* The tags' line. */}
      <div aria-hidden="true" className="mt-step-3 flex h-6 items-center gap-step-2 max-md:h-8">
        {!kept && (
          <>
            <span className="h-5 w-16 rounded-full bg-muted" />
            <span className="h-5 w-20 rounded-full bg-muted" />
          </>
        )}
      </div>
      {kept ? (
        <p className="mt-step-6 min-h-40 whitespace-pre-wrap">
          {splitScaffold(kept.body, { title: kept.title, source: kept.source, fromVault: true, shape: kept.scaffold }).visible}
        </p>
      ) : (
        // A heading and a paragraph where the words will be, at the words' own pitch.
        <div aria-hidden="true" className="mt-step-6 flex min-h-40 flex-col">
          <span className="my-[0.35lh] h-[0.5lh] w-40 rounded-sm bg-muted" />
          {["w-full", "w-11/12", "w-2/3"].map((width) => (
            <span key={width} className={cn("my-[0.3lh] h-[0.4lh] rounded-sm bg-muted", width)} />
          ))}
        </div>
      )}
    </NotePageFrame>
  );
}
