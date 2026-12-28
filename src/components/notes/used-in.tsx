import Link from "next/link";

import { KindIcon } from "@/components/shell/icons";
import type { EssayUsing } from "@/lib/pieces/queries";

/** In the details: the atomic essays that gathered this note or are linked to it, each opening its essay. Nothing while there are none. */
export function UsedIn({ essays }: { essays: EssayUsing[] }) {
  if (!essays.length) return null;

  return (
    <section aria-labelledby="note-used-in" className="flex flex-col gap-2 text-sm">
      <h3 id="note-used-in" className="flex items-baseline gap-2 font-medium">
        <KindIcon name="used in" className="self-center" />
        Used in
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{essays.length}</span>
      </h3>
      <ul className="-mx-2 flex flex-col">
        {essays.map((essay) => (
          <li key={essay.id}>
            <Link
              href={`/pieces/${essay.id}`}
              className="flex min-w-0 items-baseline justify-between gap-4 rounded-md px-step-2 py-step-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 max-md:py-step-3"
            >
              <span className="flex min-w-0 items-center gap-step-2">
              <KindIcon name="atomic essay" />
              {essay.claim ? (
                <span className="min-w-0 truncate" title={essay.claim}>
                  {essay.claim}
                </span>
              ) : (
                <span className="text-muted-foreground italic">No claim yet</span>
              )}
              </span>
              {essay.done && <span className="shrink-0 text-xs text-muted-foreground">Done</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
