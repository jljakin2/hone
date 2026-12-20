import Link from "next/link";

import type { EssayUsing } from "@/lib/pieces/queries";

/** Under "Tie it back": the essays that gathered this note, each opening its essay. Nothing while there are none. */
export function UsedIn({ essays }: { essays: EssayUsing[] }) {
  if (!essays.length) return null;

  return (
    <section aria-labelledby="note-used-in" className="flex flex-col gap-1 text-sm">
      <h2 id="note-used-in" className="font-medium">
        Used in
      </h2>
      <ul className="flex flex-col">
        {essays.map((essay) => (
          <li key={essay.id}>
            <Link
              href={`/pieces/${essay.id}`}
              className="-mx-2 flex min-w-0 items-baseline justify-between gap-4 rounded-md px-2 py-1 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {essay.claim ? (
                <span className="min-w-0 truncate">{essay.claim}</span>
              ) : (
                <span className="text-muted-foreground italic">No claim yet</span>
              )}
              {essay.done && <span className="shrink-0 text-xs text-muted-foreground">Done</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
