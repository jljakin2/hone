"use client";

import { PenLineIcon, ShapesIcon, TagIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { KindIcon } from "@/components/shell/icons";
import { useDeleteUndo } from "@/components/library/delete-undo";
import { say, useRowTags } from "@/components/library/row-tags";
import type { PickedTag } from "@/components/library/tag-dialog";
import { setGone } from "@/components/shell/count";
import { CardGrid } from "@/components/shell/card-grid";
import { DataTable, type TableSpec } from "@/components/shell/data-table";
import { type RowAction, type RowItem, Rows, type RowSection } from "@/components/shell/row";
import { useCards } from "@/components/shell/use-columns";
import { setKind } from "@/lib/notes/actions";
import type { ListQuery } from "@/lib/list-query";
import { kindLabels, primitiveKinds, type Kind } from "@/lib/notes/kinds";
import { gatherNote } from "@/lib/pieces/actions";

/** A note's row, with what its menu needs to know: a primitive's kind, which the menu changes. */
export type NoteRow = RowItem & { primitive?: Kind | null };

export type NoteSection = Omit<RowSection, "items"> & { items: NoteRow[] };

export type Deletes = { hidden: ReadonlySet<string>; remove: ReturnType<typeof useDeleteUndo> };

type PrimitiveKind = (typeof primitiveKinds)[number];

const kindChoices = primitiveKinds.map((kind) => ({ value: kind as string, label: kindLabels[kind], icon: <KindIcon name={kind} /> }));

/**
 * A list of notes read on the server, with what can be done to one from its
 * row: a primitive's kind changed, a tag added, the primitive added to an
 * atomic essay in progress, and any of them deleted, with an undo in the bar.
 * Each uses the action the note's own page and the essay's steps already use.
 */
export function NoteRows({
  label,
  sections,
  now,
  tags,
  essays,
  beside,
  extra,
  onOpen,
  pane,
  table,
  onSort,
  deletes,
  cards: asCards,
}: {
  label: string;
  sections: NoteSection[];
  now: number;
  /** Every tag the writer has, for a row's menu. */
  tags?: PickedTag[];
  /** The atomic essays in progress, for a primitive's menu. */
  essays?: { id: string; claim: string }[];
  /** On a page that shows a note beside its list: which, what a click on a row does, and what to do as one is deleted or comes back. */
  beside?: {
    current?: string | null;
    onOpen?: (id: string) => void;
    onGone: (id: string, gone: boolean) => void;
  };
  /** Opens a row in place of following its link. */
  onOpen?: (id: string) => void;
  /** The list is in a pane that scrolls by itself. */
  pane?: boolean;
  /** Lays the rows out as a table, each to tick. Without it they are a plain list. */
  table?: TableSpec;
  /** For a table kept in the browser: called with the sort a heading asks for. */
  onSort?: (change: ListQuery) => void;
  /** What else the page's rows can do, first in their menu. */
  extra?: (row: NoteRow) => RowAction[];
  /** On a page of several lists, which share one undo: what has been deleted from any of them, and the way to delete. */
  deletes?: Deletes;
  /** Always cards, and none to tick: a few notes to read on a page that is not their list. */
  cards?: boolean;
}) {
  const router = useRouter();
  const cards = useCards(table?.cards && table.list, table?.cards?.sent);
  // Deleted here and not yet gone from the list the server sends.
  const [hiddenHere, setHidden] = useState<ReadonlySet<string>>(new Set());
  const hidden = deletes?.hidden ?? hiddenHere;
  // A row's kind, changed here and not yet in the list the server sends.
  const [changed, setChanged] = useState<{ from: NoteSection[]; kinds: Map<string, PrimitiveKind> }>({ from: sections, kinds: new Map() });
  if (changed.from !== sections) setChanged({ from: sections, kinds: new Map() });
  const rows = useMemo(() => sections.flatMap((section) => section.items), [sections]);
  const tagging = useRowTags({ rows, tags });

  const removeHere = useDeleteUndo({
    hide: (ids) => {
      setHidden((now) => new Set([...now, ...ids]));
      for (const id of ids) beside?.onGone(id, true);
    },
    show: (ids) => {
      setHidden((now) => new Set([...now].filter((id) => !ids.includes(id))));
      for (const id of ids) beside?.onGone(id, false);
    },
    plainKey: beside !== undefined,
    settled: () => router.refresh(),
  });
  const remove = deletes?.remove ?? removeHere;

  const gone = new Set(rows.flatMap((row) => (hidden.has(row.id) ? [row.id] : []))).size;
  // The bar's counts go down with the row, before the server is asked again.
  useEffect(() => {
    setGone(gone);
    return () => setGone(0);
  }, [gone]);

  function actions(item: RowItem): RowAction[] {
    const row = rows.find((one) => one.id === item.id);
    if (!row) return [];
    // Anything filed can be tagged. A capture gets its tags where it is written.
    const tag: RowAction[] = tags && row.kind !== "Capture" ? [{ id: "tag", label: "Add tag…", icon: <TagIcon aria-hidden="true" />, onSelect: () => tagging.open(row) }] : [];
    if (row.primitive === undefined) return [...(extra?.(row) ?? []), ...tag];
    return [
      ...(extra?.(row) ?? []),
      {
        id: "kind",
        label: "Change kind",
        icon: <ShapesIcon aria-hidden="true" />,
        choices: kindChoices,
        value: changed.kinds.get(row.id) ?? row.primitive ?? "",
        onChoose: (value) => {
          const kind = primitiveKinds.find((one) => one === value);
          if (!kind) return;
          setChanged((now) => ({ ...now, kinds: new Map(now.kinds).set(row.id, kind) }));
          void setKind(row.id, kind).then((result) => {
            if (!result.error) return router.refresh();
            setChanged((now) => {
              const kinds = new Map(now.kinds);
              kinds.delete(row.id);
              return { ...now, kinds };
            });
            say(result.error, "error");
          });
        },
      },
      ...tag,
      ...(essays
        ? [
            {
              id: "essay",
              label: "Add to an essay",
              icon: <PenLineIcon aria-hidden="true" />,
              choices: essays.map((essay) => ({ value: essay.id, label: essay.claim || "No claim yet", icon: <KindIcon name="atomic essay" /> })),
              none: "No atomic essay in progress",
              onChoose: (value: string) => {
                const essay = essays.find((one) => one.id === value);
                void gatherNote(value, row.id).then((result) =>
                  result.error ? say(result.error, "error") : say(`Added to “${essay?.claim || "No claim yet"}”.`),
                );
              },
            },
          ]
        : []),
    ];
  }

  const shown = sections
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => !hidden.has(item.id))
        .map((item) => {
          const kind = changed.kinds.get(item.id);
          return {
            ...item,
            ...(kind ? { kind: kindLabels[kind], cells: item.cells && { ...item.cells, kind: kindLabels[kind] } } : {}),
            tags: item.tags && tagging.tagsOf(item.id),
          };
        }),
    }))
    .filter((section) => section.items.length > 0);

  const all = { label, sections: shown, now, onRemove: remove, actions, onOpen: onOpen ?? beside?.onOpen };
  const many = (items: RowItem[]) => [
    ...tagging.many(items),
    // A capture is deleted from the inbox, where what it holds can be seen.
    ...(items.every((item) => item.removable)
      ? [{ id: "delete", label: "Delete", icon: <Trash2Icon aria-hidden="true" />, keys: "Mod-⌫", removes: true, onSelect: () => remove(items) }]
      : []),
  ];
  return (
    <>
      {asCards ? (
        <CardGrid label={label} sections={shown} onRemove={remove} actions={actions} onOpen={all.onOpen} few />
      ) : table && cards ? (
        <CardGrid label={label} sections={shown} onRemove={remove} actions={actions} onOpen={all.onOpen} pane={pane} many={many} withoutSource={table.cards?.bySource} />
      ) : table ? (
        <DataTable {...all} pane={pane} table={table} onSort={onSort} many={many} />
      ) : (
        <Rows {...all} current={beside?.current} narrow={beside !== undefined} pane={pane || beside !== undefined} />
      )}
      {tags && tagging.dialog}
    </>
  );
}
