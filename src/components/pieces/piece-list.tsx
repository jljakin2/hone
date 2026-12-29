import { iconName } from "@/components/shell/icons";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { DataTable } from "@/components/shell/data-table";
import type { RowAction, RowItem, RowSection } from "@/components/shell/row";
import type { ManyActions } from "@/components/shell/select-area";
import type { TableColumn } from "@/lib/list-columns";
import type { ListQuery } from "@/lib/list-query";
import type { FinishedEssay } from "@/lib/notes/queries";
import type { PieceSummary } from "@/lib/pieces/queries";
import { stepHref, steps } from "@/lib/pieces/step";
import { sortRows } from "@/lib/sort-rows";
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

/** The columns of the essays, without the step or the progress their headings say. */
export const essayColumns = (group: string | undefined): TableColumn[] => [
  ...(group === "step" ? [] : [{ id: "step", label: "Step", sort: "step", order: [...steps, "Done"] }]),
  { id: "tags", label: "Tags", as: "tags" },
  { id: "edited", label: "Last edited", as: "date", sort: "edited", falls: true },
];

// Under Done, the heading has said it.
const doneIn = (group: string | undefined) => (group === "none" ? "Done" : null);

const pieceRow = (piece: PieceSummary, group: string | undefined): RowItem => ({
  id: piece.id,
  // Where the writer left off.
  href: stepHref(piece.id, piece.step),
  title: piece.claim,
  untitled: "No claim yet",
  kind: "Atomic essay",
  tags: piece.tags,
  cells: { step: piece.doneAt === null ? piece.step : doneIn(group), edited: piece.updatedAt },
});

const finishedRow = (essay: FinishedEssay, group: string | undefined): RowItem => ({
  id: essay.id,
  href: `/notes/${essay.id}`,
  title: essay.title,
  kind: "Atomic essay",
  tags: essay.tags,
  cells: { step: doneIn(group), edited: essay.updatedAt },
  // Kept as a note, it is deleted as one. An essay written in Hone has no delete yet.
  removable: true,
});

/** The list with no atomic essay in it. */
export function NoEssays() {
  return (
    <ListEmpty plant="sprig" action={<EmptyAction href="/pieces/new">Start an atomic essay</EmptyAction>}>
      The atomic essays you write are listed here.
    </ListEmpty>
  );
}

/**
 * The writer's atomic essays in the one table: the pieces, and the ones kept
 * as notes, which are done. They come under In progress and Done, or by the
 * step each has reached, or all together.
 */
export function PieceList({
  pieces,
  finished,
  now,
  query,
  hidden,
  tagsOf,
  many,
  onSort,
  onRemove,
  actions,
}: {
  pieces: PieceSummary[];
  finished: FinishedEssay[];
  now: number;
  /** Its `group`, "step" or "none", and otherwise in progress, then done; and its sort. */
  query: ListQuery;
  /** The columns the writer has hidden, as the server read them. */
  hidden: string[];
  /** An essay's tags as they stand now. */
  tagsOf: (id: string) => RowItem["tags"];
  many: ManyActions;
  onSort: (change: ListQuery) => void;
  onRemove?: (item: RowItem) => void;
  actions?: (item: RowItem) => RowAction[];
}) {
  const { group } = query;
  const columns = essayColumns(group);
  const rows = (essays: (PieceSummary | FinishedEssay)[]) =>
    sortRows(
      essays.map((essay) => ({ ...("claim" in essay ? pieceRow(essay, group) : finishedRow(essay, group)), tags: tagsOf(essay.id) })),
      columns,
      query,
      "title",
    );
  const going = pieces.filter((piece) => piece.doneAt === null);
  const done = [...pieces.filter((piece) => piece.doneAt !== null), ...finished];
  const sections: RowSection[] = (
    group === "none"
      ? [{ id: "essays", items: rows([...pieces, ...finished]) }]
      : [
          ...(group === "step"
            ? steps.map((step) => ({ id: `essays-${step}`, label: step, icon: iconName(step), items: rows(going.filter((piece) => piece.step === step)) }))
            : [{ id: "essays-in-progress", label: "In progress", icon: "in progress" as const, items: rows(going) }]),
          { id: "essays-done", label: "Done", icon: "done" as const, items: rows(done) },
        ]
  ).filter((section) => section.items.length > 0);

  return (
    <DataTable
      label="Atomic essays"
      sections={sections}
      now={now}
      table={{ list: "essays", columns, hidden, sorting: { path: "/essays", query, first: "title" } }}
      onSort={onSort}
      many={many}
      onRemove={onRemove}
      actions={actions}
    />
  );
}
