import Link from "next/link";

import { iconName, KindIcon } from "@/components/shell/icons";
import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";

import { Claim, count, lastChangedFirst } from "./piece-list";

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
  meta: null,
  updatedAt: essay.updatedAt,
});

/**
 * Every piece as a card in the column for its step, then Done, where the atomic
 * essays kept as notes sit too. A card opens the piece at its step, or the note.
 */
export function PieceBoard({ pieces, finished }: { pieces: PieceSummary[]; finished: FinishedEssay[] }) {
  return (
    // A canvas: the columns take the page's whole width, each no wider than a card reads well, and
    // scroll sideways where there is less. On a phone one snaps into view at a time.
    <div className="flex-1 overflow-x-auto scroll-px-step-4 p-step-4 max-md:snap-x max-md:snap-mandatory md:p-step-5">
      <div className="grid auto-cols-[minmax(15rem,85%)] grid-flow-col gap-step-3 md:auto-cols-[minmax(13.5rem,22rem)] md:justify-center-safe">
        {columns.map((column) => {
          const own = pieces.filter((piece) => columnOf(piece) === column).map(pieceCard);
          const inColumn = column === "Done" ? [...own, ...finished.map(finishedCard)].sort(lastChangedFirst) : own;
          const id = `board-${column.toLowerCase()}`;
          return (
            <section key={column} aria-labelledby={id} className="flex snap-start flex-col gap-step-2 self-start rounded-lg bg-muted/60 p-step-2">
              <h2 id={id} className="flex h-heading items-center gap-step-2 px-step-1 text-ui font-medium">
                <KindIcon name={iconName(column)} />
                {column}
                <span className="text-caption font-normal text-muted-foreground tabular-nums">{inColumn.length}</span>
              </h2>
              {inColumn.length ? (
                <ul aria-labelledby={id} className="flex flex-col gap-step-2">
                  {inColumn.map((card) => (
                    <li key={card.id}>
                      <Link
                        href={card.href}
                        className="flex flex-col gap-step-2 rounded-md border bg-card p-step-3 text-card-foreground shadow-xs outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <Claim claim={card.claim} className="line-clamp-3 text-pretty" />
                        {card.meta && <span className="text-caption text-muted-foreground">{card.meta}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-step-1 pb-step-2 text-caption text-muted-foreground text-pretty">None here</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
