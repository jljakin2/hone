"use client";

import { CircleCheckIcon, CircleDashedIcon, PlusIcon, TagIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { useDeleteUndo } from "@/components/library/delete-undo";
import { useRowTags } from "@/components/library/row-tags";
import type { PickedTag } from "@/components/library/tag-dialog";
import { showStatus } from "@/components/shell/bar-status";
import { Count } from "@/components/shell/count";

import { BarAction, ClearSearch, type ListChoice, ListControls, type ListFilter, type ListQuery, ListViews } from "@/components/shell/list-controls";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { Page } from "@/components/shell/page";
import type { RowAction, RowItem } from "@/components/shell/row";
import type { FinishedEssay } from "@/lib/notes/queries";
import { markPieceDone } from "@/lib/pieces/actions";
import type { PieceSummary } from "@/lib/pieces/queries";
import { type EssaysView, essaysViewCookie, viewFrom } from "@/lib/pieces/view";

import { markedEssay } from "./done-moment";
import { PieceBoard } from "./piece-board";
import { essayColumns, NoEssays, PieceList } from "./piece-list";

const views: ListChoice = {
  key: "view",
  label: "View",
  choices: [
    { value: "list", label: "List" },
    { value: "board", label: "Board" },
  ],
};

const group: ListChoice = {
  key: "group",
  label: "Group",
  choices: [
    { value: "progress", label: "Progress" },
    { value: "step", label: "Step" },
    { value: "none", label: "None" },
  ],
};

const sort: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "title", label: "Title" },
    { value: "step", label: "Step" },
    { value: "edited", label: "Last edited" },
  ],
};

const progress: ListFilter = {
  key: "progress",
  label: "Progress",
  choices: [
    { value: "going", label: "In progress" },
    { value: "done", label: "Done" },
  ],
};

// A year, so the choice outlasts the session.
function remember(view: EssaysView) {
  document.cookie = `${essaysViewCookie}=${view}; path=/; max-age=31536000; samesite=lax`;
}

/** The one action of the essays' page, in its bar. */
export function StartEssay() {
  return <BarAction label="New essay" icon={<PlusIcon aria-hidden="true" />} nativeButton={false} render={<Link href="/pieces/new" />} />;
}

/**
 * The essays as a list or a board, under their bar. The server reads the
 * writer's last choice from a cookie, so the page arrives already showing it.
 * Search narrows them as it is typed.
 */
export function EssaysViews({
  pieces,
  finished,
  initial,
  tags,
  hidden: hiddenColumns,
  now,
}: {
  pieces: PieceSummary[];
  finished: FinishedEssay[];
  initial: EssaysView;
  /** Every tag the writer has. */
  tags: PickedTag[];
  /** The table's columns the writer has hidden, as the server read them. */
  hidden: string[];
  /** The moment the dates are told from. */
  now: number;
}) {
  const [query, setQuery] = useState<ListQuery>({ view: initial === "board" ? "board" : undefined });
  const change = (next: ListQuery) => {
    if (next.view !== query.view) remember(viewFrom(next.view));
    setQuery(next);
  };

  const router = useRouter();
  // Deleted here and not yet gone from what the server sent.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const remove = useDeleteUndo({
    hide: (ids) => setHidden((now) => new Set([...now, ...ids])),
    show: (ids) => setHidden((now) => new Set([...now].filter((id) => !ids.includes(id)))),
    settled: () => router.refresh(),
  });
  const kept = finished.filter((essay) => !hidden.has(essay.id));
  const tagging = useRowTags({
    rows: useMemo(
      () => [
        ...pieces.map(({ id, claim, tags }) => ({ id, title: claim, tags, href: `/pieces/${id}`, kind: "Atomic essay" })),
        ...finished.map(({ id, title, tags }) => ({ id, title, tags, href: `/notes/${id}`, kind: "Atomic essay" })),
      ],
      [pieces, finished],
    ),
    tags,
  });

  // An essay written in Hone is marked done, or taken back up, from its row, as from its own steps.
  function actions(item: RowItem): RowAction[] {
    const piece = pieces.find((one) => one.id === item.id);
    const tag: RowAction = { id: "tag", label: "Add tag…", icon: <TagIcon aria-hidden="true" />, onSelect: () => tagging.open(item) };
    if (!piece) return [tag];
    const done = piece.doneAt !== null;
    return [
      {
        id: "done",
        label: done ? "Take back up" : "Mark as done",
        icon: done ? <CircleDashedIcon aria-hidden="true" /> : <CircleCheckIcon aria-hidden="true" />,
        onSelect: () => {
          const celebrate = markedEssay(piece.id, !done);
          void markPieceDone(piece.id, !done).then((result) => {
            if (result.error) return showStatus({ message: result.error, tone: "error" });
            celebrate();
            router.refresh();
          });
        },
      },
      tag,
    ];
  }

  const all = pieces.length + kept.length;
  const words = query.q?.toLowerCase().split(/\s+/) ?? [];
  const matches = (title: string) => words.every((word) => title.toLowerCase().includes(word));
  const shownPieces = pieces.filter((piece) => matches(piece.claim) && (!query.progress || (query.progress === "done") === (piece.doneAt !== null)));
  const shownFinished = query.progress === "going" ? [] : kept.filter((essay) => matches(essay.title));
  const shown = shownPieces.length + shownFinished.length;
  const board = query.view === "board" && all > 0 && shown > 0;

  return (
    <Page
      // The board is a canvas, edge to edge, under the same bar as the list it is another view of.
      type={board ? "canvas" : "list"}
      bar="list"
      title="Atomic Essays" icon="atomic essay"
      count={<Count all={all} />}
      views={all > 0 && <ListViews path="/essays" query={query} views={views} onChange={change} />}
      list={
        <ListControls
          path="/essays"
          query={query}
          search="Search atomic essays"
          views={views}
          filters={[progress]}
          // The board has its own columns, in the order of the steps.
          group={board ? undefined : group}
          sort={board ? undefined : sort}
          columns={board ? undefined : { list: "essays", columns: essayColumns(query.group) }}
          found={{ shown, all }}
          onChange={change}
        >
          <StartEssay />
        </ListControls>
      }
    >
      {!all ? (
        <NoEssays />
      ) : !shown ? (
        query.q ? (
          <ListEmpty action={<ClearSearch />}>Nothing matches “{query.q}”.</ListEmpty>
        ) : (
          <ListEmpty action={<EmptyAction onClick={() => change({ ...query, progress: undefined })}>Clear filters</EmptyAction>}>
            No atomic essays are {query.progress === "done" ? "done" : "in progress"}.
          </ListEmpty>
        )
      ) : board ? (
        <PieceBoard pieces={shownPieces} finished={shownFinished} />
      ) : (
        <PieceList
          pieces={shownPieces}
          finished={shownFinished}
          now={now}
          query={query}
          hidden={hiddenColumns}
          tagsOf={tagging.tagsOf}
          onSort={(next) => change({ ...query, ...next })}
          onRemove={remove}
          actions={actions}
          many={(items) => [
            ...tagging.many(items),
            // An essay written in Hone has no delete, so with one ticked none is offered that would pass it by.
            ...(items.every((item) => item.removable)
              ? [{ id: "delete", label: "Delete", icon: <Trash2Icon aria-hidden="true" />, keys: "Mod-⌫", removes: true, onSelect: () => remove(items) }]
              : []),
          ]}
        />
      )}
      {tagging.dialog}
    </Page>
  );
}
