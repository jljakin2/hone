import Link from "next/link";

import type { SourceSummary } from "@/lib/notes/queries";

/** The sources of one type, each with how many notes came from it. */
export function SourceGroup({ id, label, sources }: { id: string; label: string; sources: SourceSummary[] }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h2 id={id} className="flex items-baseline gap-2 px-3 text-sm font-medium">
        {label}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{sources.length}</span>
      </h2>
      <ul aria-labelledby={id} className="flex flex-col gap-px">
        {sources.map((source) => (
          <li key={source.id}>
            <Link
              href={`/notes/${source.id}`}
              className="flex min-w-0 items-baseline justify-between gap-4 rounded-md px-3 py-2 text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 truncate">{source.title}</span>
              {source.noteCount > 0 && (
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {source.noteCount} {source.noteCount === 1 ? "primitive" : "primitives"}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
