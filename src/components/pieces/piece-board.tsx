import Link from "next/link";

import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";

import { Claim, count, fromVault, lastChangedFirst } from "./piece-list";

const columns = [...steps, "Done"] as const;
type Column = (typeof columns)[number];

const columnOf = (piece: PieceSummary): Column => (piece.doneAt === null ? piece.step : "Done");

type Card = { id: string; href: string; claim: string; meta: string | null; updatedAt: string };

const pieceCard = (piece: PieceSummary): Card => ({
  id: piece.id,
  href: stepHref(piece.id, piece.step),
  claim: piece.claim,
  meta: `${count(piece.ideaCount, "idea", "ideas")} · ${count(piece.noteCount, "primitive", "primitives")}`,
  updatedAt: piece.updatedAt,
});

const finishedCard = (essay: FinishedEssay): Card => ({
  id: essay.id,
  href: `/notes/${essay.id}`,
  claim: essay.title,
  meta: essay.fromVault ? fromVault : null,
  updatedAt: essay.updatedAt,
});

/**
 * Every piece as a card in the column for its step, then Done, where the atomic
 * essays kept as notes sit too. A card opens the piece at its step, or the note.
 */
export function PieceBoard({ pieces, finished }: { pieces: PieceSummary[]; finished: FinishedEssay[] }) {
  return (
    // On a phone the columns scroll sideways, one snapping into view at a time.
    <div className="-mx-4 snap-x snap-mandatory overflow-x-auto scroll-px-4 px-4 pb-2 md:-mx-6 md:scroll-px-6 md:px-6">
      <div className="grid auto-cols-[minmax(15rem,85%)] grid-flow-col gap-3 md:auto-cols-[minmax(11rem,1fr)]">
        {columns.map((column) => {
          const own = pieces.filter((piece) => columnOf(piece) === column).map(pieceCard);
          const inColumn = column === "Done" ? [...own, ...finished.map(finishedCard)].sort(lastChangedFirst) : own;
          const id = `board-${column.toLowerCase()}`;
          return (
            <section key={column} aria-labelledby={id} className="flex snap-start flex-col gap-2 rounded-lg bg-muted/60 p-2">
              <h2 id={id} className="flex items-baseline gap-2 px-1.5 pt-0.5 text-sm font-medium">
                {column}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">{inColumn.length}</span>
              </h2>
              {inColumn.length ? (
                <ul aria-labelledby={id} className="flex flex-col gap-2">
                  {inColumn.map((card) => (
                    <li key={card.id}>
                      <Link
                        href={card.href}
                        className="flex flex-col gap-2 rounded-md border bg-card p-3 text-card-foreground shadow-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <Claim claim={card.claim} className="line-clamp-3 text-pretty" />
                        {card.meta && <span className="text-xs text-muted-foreground">{card.meta}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-1.5 pt-1 pb-3 text-xs text-muted-foreground text-pretty">No atomic essays here</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
