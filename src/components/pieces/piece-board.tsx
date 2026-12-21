import Link from "next/link";

import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";

import { Claim, count } from "./piece-list";

const columns = [...steps, "Done"] as const;
type Column = (typeof columns)[number];

const columnOf = (piece: PieceSummary): Column => (piece.doneAt === null ? piece.step : "Done");

/** Every piece as a card in the column for its step, then Done. A card opens the piece at its step. */
export function PieceBoard({ pieces }: { pieces: PieceSummary[] }) {
  return (
    // On a phone the columns scroll sideways, one snapping into view at a time.
    <div className="-mx-4 snap-x snap-mandatory overflow-x-auto scroll-px-4 px-4 pb-2 md:-mx-6 md:scroll-px-6 md:px-6">
      <div className="grid auto-cols-[minmax(15rem,85%)] grid-flow-col gap-3 md:auto-cols-[minmax(11rem,1fr)]">
        {columns.map((column) => {
          const inColumn = pieces.filter((piece) => columnOf(piece) === column);
          const id = `board-${column.toLowerCase()}`;
          return (
            <section key={column} aria-labelledby={id} className="flex snap-start flex-col gap-2 rounded-lg bg-muted/60 p-2">
              <h2 id={id} className="flex items-baseline gap-2 px-1.5 pt-0.5 text-sm font-medium">
                {column}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">{inColumn.length}</span>
              </h2>
              {inColumn.length ? (
                <ul aria-labelledby={id} className="flex flex-col gap-2">
                  {inColumn.map((piece) => (
                    <li key={piece.id}>
                      <Link
                        href={stepHref(piece.id, piece.step)}
                        className="flex flex-col gap-2 rounded-md border bg-card p-3 text-card-foreground shadow-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <Claim claim={piece.claim} className="line-clamp-3 text-pretty" />
                        <span className="text-xs text-muted-foreground">
                          {count(piece.ideaCount, "idea", "ideas")} · {count(piece.noteCount, "note", "notes")}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-1.5 pt-1 pb-3 text-xs text-muted-foreground">No essays here</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
