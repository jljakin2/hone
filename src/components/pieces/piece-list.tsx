import { cn } from "cn";
import Link from "next/link";
import { Fragment } from "react";

import type { FinishedEssay } from "@/lib/notes/queries";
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

export const fromVault = "From your vault";

export const lastChangedFirst = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

type Row = { id: string; href: string; claim: string; meta: string[]; updatedAt: string };

const pieceRow = (piece: PieceSummary): Row => ({
  id: piece.id,
  href: `/pieces/${piece.id}`,
  claim: piece.claim,
  meta: [count(piece.ideaCount, "idea", "ideas"), count(piece.noteCount, "primitive gathered", "primitives gathered")],
  updatedAt: piece.updatedAt,
});

const finishedRow = (essay: FinishedEssay): Row => ({
  id: essay.id,
  href: `/notes/${essay.id}`,
  claim: essay.title,
  meta: essay.fromVault ? [fromVault] : [],
  updatedAt: essay.updatedAt,
});

/** One group of atomic essays: each claim, or a note that it has none yet, over a muted line about it. */
function Rows({ rows, labelledBy, label }: { rows: Row[]; labelledBy?: string; label?: string }) {
  return (
    <ul aria-labelledby={labelledBy} aria-label={label} className="flex flex-col gap-px">
      {rows.map((row) => (
        <li key={row.id}>
          <Link
            href={row.href}
            className="flex flex-col gap-1 rounded-md px-3 py-2.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Claim claim={row.claim} className="line-clamp-2" />
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              {row.meta.map((said) => (
                <Fragment key={said}>
                  <span>{said}</span>
                  <span aria-hidden="true">·</span>
                </Fragment>
              ))}
              <time dateTime={row.updatedAt}>{dateFormat.format(new Date(row.updatedAt))}</time>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Group({ id, title, rows }: { id: string; title: string; rows: Row[] }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h2 id={id} className="flex items-baseline gap-2 px-3 text-sm font-medium">
        {title}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{rows.length}</span>
      </h2>
      <Rows rows={rows} labelledBy={id} />
    </section>
  );
}

/**
 * The writer's atomic essays: the pieces, and the ones kept as notes, which are
 * done. Once any is done, they sit under two plain headings: In progress, then Done.
 */
export function PieceList({ pieces, finished }: { pieces: PieceSummary[]; finished: FinishedEssay[] }) {
  if (!pieces.length && !finished.length) {
    return <p className="px-3 py-8 text-sm text-muted-foreground text-pretty">No atomic essays yet. Start one with a first guess at what it says.</p>;
  }

  const inProgress = pieces.filter((piece) => piece.doneAt === null).map(pieceRow);
  const donePieces = pieces.filter((piece) => piece.doneAt !== null).map(pieceRow);
  const done = [...donePieces, ...finished.map(finishedRow)].sort(lastChangedFirst);
  if (!done.length) return <Rows rows={inProgress} label="Atomic essays" />;

  return (
    <div className="flex flex-col gap-8">
      {inProgress.length > 0 && <Group id="essays-in-progress" title="In progress" rows={inProgress} />}
      <Group id="essays-done" title="Done" rows={done} />
    </div>
  );
}
