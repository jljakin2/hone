import { PenLineIcon } from "lucide-react";
import Link from "next/link";

import { ListEmpty } from "@/components/shell/list-empty";
import { type RowItem, Rows, type RowSection } from "@/components/shell/row";
import { buttonVariants } from "@/components/ui/button";
import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { type Step, stepHref, steps } from "@/lib/pieces/step";
import { cn } from "@/lib/utils";

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A piece's claim, or a quiet note that it has none yet. */
export function Claim({ claim, className }: { claim: string; className?: string }) {
  return claim ? (
    <span className={cn("text-ui font-medium", className)}>{claim}</span>
  ) : (
    <span className="text-ui text-muted-foreground italic">No claim yet</span>
  );
}

export const fromVault = "From your vault";

export const lastChangedFirst = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

/** How far along an essay is: a dot for each step reached, then the step's name. */
function Progress({ step }: { step: Step }) {
  const reached = steps.indexOf(step);
  return (
    <span className="flex items-center gap-step-2">
      <span aria-hidden="true" className="flex items-center gap-0.5">
        {steps.map((one, at) => (
          <span key={one} className={cn("size-1.5 rounded-full", at <= reached ? "bg-muted-foreground" : "bg-border")} />
        ))}
      </span>
      {step}
    </span>
  );
}

const pieceRow = (piece: PieceSummary): RowItem => ({
  id: piece.id,
  // Where the writer left off.
  href: stepHref(piece.id, piece.step),
  title: piece.claim,
  untitled: "No claim yet",
  mark: "essay",
  kind: "Atomic essay",
  meta: piece.doneAt === null ? <Progress step={piece.step} /> : "Written in Hone",
  at: piece.updatedAt,
});

const finishedRow = (essay: FinishedEssay): RowItem => ({
  id: essay.id,
  href: `/notes/${essay.id}`,
  title: essay.title,
  mark: "essay",
  kind: "Atomic essay",
  at: essay.updatedAt,
});

/** The list with no atomic essay in it. */
export function NoEssays() {
  return (
    <ListEmpty
      icon={<PenLineIcon />}
      title="No atomic essays yet"
      action={
        <Link href="/pieces/new" className={buttonVariants({ variant: "outline" })}>
          Start an atomic essay
        </Link>
      }
    >
      One starts from a first guess at what it says.
    </ListEmpty>
  );
}

/**
 * The writer's atomic essays in the one list: the pieces, and the ones kept as
 * notes, which are done. Once any is done, they sit under two plain headings:
 * In progress, then Done.
 */
export function PieceList({ pieces, finished, now }: { pieces: PieceSummary[]; finished: FinishedEssay[]; now: number }) {
  const inProgress = pieces.filter((piece) => piece.doneAt === null).map(pieceRow);
  const donePieces = pieces.filter((piece) => piece.doneAt !== null);
  const done = [...donePieces, ...finished].sort(lastChangedFirst).map((essay) => ("claim" in essay ? pieceRow(essay) : finishedRow(essay)));
  const sections: RowSection[] = done.length
    ? [
        { id: "essays-in-progress", label: "In progress", items: inProgress },
        { id: "essays-done", label: "Done", items: done },
      ].filter((section) => section.items.length > 0)
    : [{ id: "essays", items: inProgress }];

  return <Rows label="Atomic essays" sections={sections} now={now} columns={{ meta: true }} />;
}
