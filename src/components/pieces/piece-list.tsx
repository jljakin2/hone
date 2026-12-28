import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { type RowAction, type RowItem, Rows, type RowSection } from "@/components/shell/row";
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

const pieceRow = (piece: PieceSummary, dated: boolean): RowItem => ({
  id: piece.id,
  // Where the writer left off.
  href: stepHref(piece.id, piece.step),
  title: piece.claim,
  untitled: "No claim yet",
  kind: "Atomic essay",
  meta: piece.doneAt === null ? `${piece.step} · ${counts(piece)}` : counts(piece),
  at: dated ? piece.updatedAt : undefined,
});

const finishedRow = (essay: FinishedEssay, dated: boolean): RowItem => ({
  id: essay.id,
  href: `/notes/${essay.id}`,
  title: essay.title,
  kind: "Atomic essay",
  at: dated ? essay.updatedAt : undefined,
  // Kept as a note, it is deleted as one. An essay written in Hone has no delete yet.
  removable: true,
});

/** An essay's claim, or the title of one kept as a note. */
const nameOf = (essay: PieceSummary | FinishedEssay) => ("claim" in essay ? essay.claim : essay.title);

const byName = (a: PieceSummary | FinishedEssay, b: PieceSummary | FinishedEssay) =>
  // One with no claim yet comes last.
  Number(!nameOf(a)) - Number(!nameOf(b)) || nameOf(a).localeCompare(nameOf(b));

/** The list with no atomic essay in it. */
export function NoEssays() {
  return (
    <ListEmpty action={<EmptyAction href="/pieces/new">Start an atomic essay</EmptyAction>}>
      The atomic essays you write are listed here.
    </ListEmpty>
  );
}

/**
 * The writer's atomic essays in the one list: the pieces, and the ones kept as
 * notes, which are done. They come under In progress and Done, or by the step
 * each has reached, or all together, and a date shows only in the order of one.
 */
export function PieceList({
  pieces,
  finished,
  now,
  group,
  sort,
  onRemove,
  actions,
}: {
  pieces: PieceSummary[];
  finished: FinishedEssay[];
  now: number;
  /** "step" or "none"; otherwise in progress, then done. */
  group?: string;
  /** "edited" for the last changed first; otherwise by title. */
  sort?: string;
  onRemove?: (item: RowItem) => void;
  actions?: (item: RowItem) => RowAction[];
}) {
  const dated = sort === "edited";
  const rows = (essays: (PieceSummary | FinishedEssay)[]) =>
    [...essays].sort(dated ? lastChangedFirst : byName).map((essay) => ("claim" in essay ? pieceRow(essay, dated) : finishedRow(essay, dated)));
  const going = pieces.filter((piece) => piece.doneAt === null);
  const done = [...pieces.filter((piece) => piece.doneAt !== null), ...finished];
  const sections: RowSection[] = (
    group === "none"
      ? [{ id: "essays", items: rows([...pieces, ...finished]) }]
      : [
          ...(group === "step"
            ? steps.map((step) => ({ id: `essays-${step}`, label: step, items: rows(going.filter((piece) => piece.step === step)) }))
            : [{ id: "essays-in-progress", label: "In progress", items: rows(going) }]),
          { id: "essays-done", label: "Done", items: rows(done) },
        ]
  ).filter((section) => section.items.length > 0);

  return <Rows label="Atomic essays" sections={sections} now={now} onRemove={onRemove} actions={actions} />;
}
