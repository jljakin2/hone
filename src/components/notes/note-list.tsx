import Link from "next/link";

import { kindLabels } from "@/lib/notes/kinds";
import type { NoteSummary } from "@/lib/notes/queries";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function NoteList({ notes, empty }: { notes: NoteSummary[]; empty: React.ReactNode }) {
  if (!notes.length) {
    return <p className="px-3 py-8 text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <ul aria-label="Notes" className="flex flex-col gap-px">
      {notes.map((note) => (
        <li key={note.id}>
          <NoteRow note={note} />
        </li>
      ))}
    </ul>
  );
}

/** One note in a list, opening it. `when` stands in for the date it was made. */
export function NoteRow({ note, when }: { note: NoteSummary; when?: React.ReactNode }) {
  return (
    <Link
      href={`/notes/${note.id}`}
      className="flex min-w-0 flex-1 flex-col gap-1 rounded-md px-3 py-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="truncate text-sm font-medium">{note.title}</span>
      <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        {note.kind && (
          <>
            <span>{kindLabels[note.kind]}</span>
            <span aria-hidden="true">·</span>
          </>
        )}
        {when ?? <time dateTime={note.createdAt}>{dateFormat.format(new Date(note.createdAt))}</time>}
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
