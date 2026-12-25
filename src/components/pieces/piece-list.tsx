import { PenLineIcon } from "lucide-react";
import Link from "next/link";

import { ListEmpty } from "@/components/shell/list-empty";
import { type RowAction, type RowItem, Rows, type RowSection } from "@/components/shell/row";
import { buttonVariants } from "@/components/ui/button";
import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";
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

export const lastChangedFirst = (a: { updatedAt: string }, b: { updatedAt: string }) => b.updatedAt.localeCompare(a.updatedAt);

const counts = (piece: PieceSummary) =>
  `${count(piece.ideaCount, "idea", "ideas")} · ${count(piece.noteCount, "primitive", "primitives")} gathered`;

const stepMarks = ["step-1", "step-2", "step-3", "step-4"] as const;

const pieceRow = (piece: PieceSummary): RowItem => ({
  id: piece.id,
  // Where the writer left off.
  href: stepHref(piece.id, piece.step),
  title: piece.claim,
  untitled: "No claim yet",
  // In progress, the mark fills as far as the step; done, it is the essay's own shape.
  mark: piece.doneAt === null ? stepMarks[steps.indexOf(piece.step)] : "essay",
  kind: "Atomic essay",
  meta: piece.doneAt === null ? `${piece.step} · ${counts(piece)}` : counts(piece),
  at: piece.updatedAt,
});

const finishedRow = (essay: FinishedEssay): RowItem => ({
  id: essay.id,
  href: `/notes/${essay.id}`,
  title: essay.title,
  mark: "essay",
  kind: "Atomic essay",
  at: essay.updatedAt,
  // Kept as a note, it is deleted as one. An essay written in Hone has no delete yet.
  removable: true,
});

/** The list with no atomic essay in it. */
export function NoEssays() {
  return (
    <ListEmpty
      icon={<PenLineIcon />}
      title="No atomic essays yet"
      action={
        <Link href="/pieces/new" className={buttonVariants()}>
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
export function PieceList({
  pieces,
  finished,
  now,
  onRemove,
  actions,
}: {
  pieces: PieceSummary[];
  finished: FinishedEssay[];
  now: number;
  onRemove?: (item: RowItem) => void;
  actions?: (item: RowItem) => RowAction[];
}) {
  const inProgress = pieces.filter((piece) => piece.doneAt === null).map(pieceRow);
  const donePieces = pieces.filter((piece) => piece.doneAt !== null);
  const done = [...donePieces, ...finished].sort(lastChangedFirst).map((essay) => ("claim" in essay ? pieceRow(essay) : finishedRow(essay)));
  const sections: RowSection[] = done.length
    ? [
        { id: "essays-in-progress", label: "In progress", items: inProgress },
        { id: "essays-done", label: "Done", items: done },
      ].filter((section) => section.items.length > 0)
    : [{ id: "essays", items: inProgress }];

  return <Rows label="Atomic essays" sections={sections} now={now} onRemove={onRemove} actions={actions} />;
}
