import Link from "next/link";

import { Mark } from "@/components/shell/mark";
import { cn } from "@/lib/utils";

import type { Memory } from "./memories";

/**
 * Something the writer wrote before: its title and how it starts. `held` keeps
 * it one height whatever it says, for a place where another will take its turn.
 */
export function MemoryCard({ memory, held = false }: { memory: Memory; held?: boolean }) {
  return (
    <article
      className={cn(
        "relative -mx-step-2 flex flex-col gap-step-1 rounded-md p-step-2 has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-inset pointer-fine:hover:bg-accent",
        held && "h-30",
      )}
    >
      <h3 className={cn("text-ui font-medium", held ? "truncate" : "text-balance")}>
        <Link href={`/notes/${memory.id}`} title={held ? memory.title : undefined} className="outline-none after:absolute after:inset-0">
          {memory.title}
        </Link>
      </h3>
      {memory.words && <p className="line-clamp-3 shrink-0 text-ui text-pretty text-muted-foreground">{memory.words}</p>}
      <p className="flex min-w-0 items-center gap-step-1 text-caption text-muted-foreground">
        <Mark of={memory.mark} className="size-3" />
        <span className="truncate">{memory.source ? `${memory.kind} · ${memory.source}` : memory.kind}</span>
      </p>
    </article>
  );
}

/** A held card's place while it is read. */
export function MemoryCardSkeleton() {
  return (
    <div className="-mx-step-2 flex flex-col gap-step-1 p-step-2">
      <div className="flex h-5 items-center">
        <div className="h-3.5 w-1/2 rounded-md bg-muted" />
      </div>
      <div className="flex h-15 flex-col justify-around">
        <div className="h-3 rounded-md bg-muted" />
        <div className="h-3 rounded-md bg-muted" />
        <div className="h-3 w-2/3 rounded-md bg-muted" />
      </div>
      <div className="flex h-4 items-center">
        <div className="h-3 w-24 rounded-md bg-muted" />
      </div>
    </div>
  );
}
