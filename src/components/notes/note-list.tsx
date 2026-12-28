import Link from "next/link";

import { kindLabels, sourceTypeLabels } from "@/lib/notes/kinds";
import type { MixedNote, NoteSummary } from "@/lib/notes/queries";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** `sourceType` and `inInbox` come only with a list that mixes notes, sources and captures. */
type Row = NoteSummary & Partial<Pick<MixedNote, "sourceType" | "inInbox">>;

/** What a note is, in a word or two: a source by its type, a capture by where it waits. */
export function whatItIs({ kind, sourceType, inInbox }: Pick<Row, "kind" | "sourceType" | "inInbox">): string | null {
  if (inInbox) return "In the inbox";
  if (sourceType) return sourceTypeLabels[sourceType].one;
  return kind && kindLabels[kind];
}

export function NoteList({ notes, empty, label = "Primitives" }: { notes: Row[]; empty: React.ReactNode; label?: string }) {
  if (!notes.length) {
    return <p className="px-3 py-8 text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <ul aria-label={label} className="flex flex-col gap-px">
      {notes.map((note) => (
        <li key={note.id}>
          <NoteRow note={note} />
        </li>
      ))}
    </ul>
  );
}

/** One note in a list, opening it. `when` stands in for the date it was made. */
export function NoteRow({ note, when }: { note: Row; when?: React.ReactNode }) {
  const is = whatItIs(note);
  return (
    <Link
      href={`/notes/${note.id}`}
      className="flex min-w-0 flex-1 flex-col gap-1 rounded-md px-step-3 py-step-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="truncate text-sm font-medium">{note.title}</span>
      <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        {is && (
          <>
            <span className="shrink-0">{is}</span>
            <span aria-hidden="true">·</span>
          </>
        )}
        {/* The tags give way, never the date: a primitive from a vault can have a line of them. */}
        <span className="shrink-0">{when ?? <time dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time>}</span>
        {note.tags.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="truncate">{note.tags.map((tag) => tag.name).join(", ")}</span>
          </>
        )}
      </span>
    </Link>
  );
}
