"use client";

import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import { kindLabels } from "@/lib/notes/kinds";
import { isNoteFields } from "@/lib/notes/note-save";
import { sourceLine } from "@/lib/notes/source";

import { nearbyGrid } from "./nearby-layout";
import { noteStore } from "./note-store";

// The kept copy of a note, as stored, so the snapshot is stable.
function keptCopy(id: string | undefined): string | null {
  const found = noteStore.kept().find((kept) => kept.id === id?.toLowerCase());
  return found ? JSON.stringify(found.value) : null;
}

const nothing = () => () => {};

/**
 * The note page's frame, on screen before the note arrives: its columns, the
 * title's place with the "…" beside it, and the line under it, laid out as the
 * note will be so nothing moves when it lands. If this browser kept a copy of
 * the note, that copy shows at once. Nothing pulses.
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
    <div data-note-frame className="@container">
      <div className={nearbyGrid}>
        <div className="flex min-w-0 max-w-measure flex-col gap-10 text-reading">
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2">
              {kept?.title ? (
                <h1 className="min-w-0 flex-1 text-2xl leading-tight font-semibold tracking-tight text-balance">
                  {kept.title}
                </h1>
              ) : (
                <div data-note-frame-title aria-hidden="true" className="h-8 w-2/3 rounded-md bg-muted" />
              )}
              {/* The "…" comes with the note; until then its place is kept, with nothing to press. */}
              <div data-note-frame-actions aria-hidden="true" className="ms-auto mt-1 size-7 shrink-0" />
            </div>
            <p className="flex h-8 items-center gap-1.5 text-sm text-muted-foreground">
              {kept && (
                <>
                  <span>{kindLabels[kept.kind]}</span>
                  {source && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{source}</span>
                    </>
                  )}
                </>
              )}
            </p>
            <p className="mt-3 min-h-40 whitespace-pre-wrap">{kept?.body}</p>
          </div>
        </div>
        <div aria-hidden="true" className="h-48 w-full rounded-xl bg-muted/50" />
      </div>
    </div>
  );
}
