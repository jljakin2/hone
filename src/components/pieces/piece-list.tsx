import { cn } from "cn";
import Link from "next/link";

import type { PieceSummary } from "@/lib/pieces/queries";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A piece's claim, or a quiet note that it has none yet. */
export function Claim({ claim, className }: { claim: string; className?: string }) {
  return claim ? (
    <span className={cn("text-sm font-medium", className)}>{claim}</span>
  ) : (
    <span className="text-sm text-muted-foreground italic">No claim yet</span>
  );
}

/** One group of pieces: each claim, or a note that it has none yet, over a muted line of counts. */
function Rows({ pieces, labelledBy, label }: { pieces: PieceSummary[]; labelledBy?: string; label?: string }) {
  return (
    <ul aria-labelledby={labelledBy} aria-label={label} className="flex flex-col gap-px">
      {pieces.map((piece) => (
        <li key={piece.id}>
          <Link
            href={`/pieces/${piece.id}`}
            className="flex flex-col gap-1 rounded-md px-3 py-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Claim claim={piece.claim} className="line-clamp-2" />
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <span>{count(piece.ideaCount, "idea", "ideas")}</span>
              <span aria-hidden="true">·</span>
              <span>{count(piece.noteCount, "note gathered", "notes gathered")}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={piece.updatedAt}>{dateFormat.format(new Date(piece.updatedAt))}</time>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Group({ id, title, pieces }: { id: string; title: string; pieces: PieceSummary[] }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h2 id={id} className="flex items-baseline gap-2 px-3 text-sm font-medium">
        {title}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{pieces.length}</span>
      </h2>
      <Rows pieces={pieces} labelledBy={id} />
    </section>
  );
}

/** The writer's pieces. Once any is done, they sit under two plain headings: In progress, then Done. */
export function PieceList({ pieces }: { pieces: PieceSummary[] }) {
  if (!pieces.length) {
    return <p className="px-3 py-8 text-sm text-muted-foreground text-pretty">No pieces yet. Start one with a first guess at what it says.</p>;
  }

  const done = pieces.filter((piece) => piece.doneAt !== null);
  if (!done.length) return <Rows pieces={pieces} label="Pieces" />;
  const inProgress = pieces.filter((piece) => piece.doneAt === null);

  return (
    <div className="flex flex-col gap-8">
      {inProgress.length > 0 && <Group id="essays-in-progress" title="In progress" pieces={inProgress} />}
      <Group id="essays-done" title="Done" pieces={done} />
    </div>
  );
}
