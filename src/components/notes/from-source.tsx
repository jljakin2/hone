import Link from "next/link";

import { iconName, KindIcon } from "@/components/shell/icons";
import type { MixedNote } from "@/lib/notes/queries";

import { whatItIs } from "./note-list";

/** In a source's details: the primitives that came from it, each with its kind. */
export function FromSource({ notes }: { notes: MixedNote[] }) {
  return (
    <section aria-labelledby="from-source" className="flex flex-col gap-2 text-sm">
      <h3 id="from-source" className="flex items-baseline gap-2 font-medium">
        <KindIcon name="from this source" className="self-center" />
        From this source
        {notes.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{notes.length}</span>}
      </h3>
      {notes.length === 0 ? (
        <p className="text-pretty text-muted-foreground">No primitives from it yet. Give a primitive this source and it shows here.</p>
      ) : (
        <ul aria-labelledby="from-source" className="-mx-2 flex flex-col">
          {notes.map((note) => (
            <li key={note.id}>
              <Link
                href={`/notes/${note.id}`}
                className="flex min-w-0 items-baseline justify-between gap-4 rounded-md px-step-2 py-step-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-step-3"
              >
                <span className="flex min-w-0 items-center gap-step-2" title={note.title}>
                  <KindIcon name={iconName(whatItIs(note)?.split(" · ").at(-1))} />
                  <span className="truncate">{note.title}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{whatItIs(note)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
