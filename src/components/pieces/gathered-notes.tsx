import Link from "next/link";
import { useId } from "react";

import { kindLabels } from "@/lib/notes/kinds";
import type { GatheredNote } from "@/lib/pieces/queries";

/** The gather step, with these tags ticked. */
export function gatherHref(pieceId: string, tagIds: string[]) {
  const query = new URLSearchParams(tagIds.map((id) => ["tag", id]));
  return `/pieces/${pieceId}/gather${tagIds.length ? `?${query}` : ""}`;
}

/**
 * A note opened from a piece carries the piece, so the note screen can lead
 * back. Opened from Gather, it also carries the ticked tags, to come back to.
 */
export function noteFromPiece(noteId: string, pieceId: string, gatherTags?: string[]) {
  const query = new URLSearchParams({ piece: pieceId });
  if (gatherTags) {
    query.set("step", "gather");
    for (const id of gatherTags) query.append("tag", id);
  }
  return `/notes/${noteId}?${query}`;
}

/** The notes gathered for the piece so far, each opening its note. */
export function GatheredNotes({ pieceId, notes }: { pieceId: string; notes: GatheredNote[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium">
        Gathered primitives
      </h2>
      {notes.length ? (
        <ul aria-label="Gathered primitives" className="flex flex-col gap-px">
          {notes.map((note) => (
            <li key={note.id}>
              <Link
                href={noteFromPiece(note.id, pieceId)}
                className="flex items-baseline gap-2 rounded-md px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="min-w-0 truncate">{note.title}</span>
                {note.kind && <span className="shrink-0 text-xs text-muted-foreground">{kindLabels[note.kind]}</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground text-pretty">No primitives gathered yet.</p>
      )}
    </section>
  );
}
