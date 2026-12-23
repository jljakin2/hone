import Link from "next/link";

import type { MixedNote } from "@/lib/notes/queries";

import { whatItIs } from "./note-list";

/** On a source's page, above its words: the notes that came from it, each with its kind. */
export function FromSource({ notes }: { notes: MixedNote[] }) {
  return (
    <section aria-labelledby="from-source" className="flex flex-col gap-1 text-sm">
      <h2 id="from-source" className="flex items-baseline gap-2 font-medium">
        From this source
        {notes.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{notes.length}</span>}
      </h2>
      {notes.length === 0 ? (
        <p className="text-pretty text-muted-foreground">No primitives from it yet. Give a primitive this source and it shows here.</p>
      ) : (
        <ul aria-labelledby="from-source" className="flex flex-col">
          {notes.map((note) => (
            <li key={note.id}>
              <Link
                href={`/notes/${note.id}`}
                className="-mx-2 flex min-w-0 items-baseline justify-between gap-4 rounded-md px-2 py-1 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="min-w-0 truncate">{note.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{whatItIs(note)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
