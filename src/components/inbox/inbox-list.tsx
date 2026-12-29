"use client";

import { Trash2Icon } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";

import { useRowTags } from "@/components/library/row-tags";
import { DataTable } from "@/components/shell/data-table";
import { ClearSearch } from "@/components/shell/list-controls";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { Kbd } from "@/components/ui/kbd";
import type { RowAction, RowItem, RowSection } from "@/components/shell/row";
import { urlsIn } from "@/lib/links/preview-text";
import type { TableColumn } from "@/lib/list-columns";
import type { ListQuery } from "@/lib/list-query";
import { firstLine } from "@/lib/notes/label";
import { sortRows } from "@/lib/sort-rows";

import { hasAside, isRetrying, onRetrying, refusalOf } from "./capture-store";
import type { Card } from "./pile-context";

/** What a capture is called in the list: the writer's own title, or else their first line. */
export const captureTitle = (card: Card) => card.title.trim() || firstLine(card.body);

export const inboxColumns: TableColumn[] = [
  { id: "holds", label: "Holds" },
  { id: "added", label: "Added", as: "date", sort: "added", falls: true },
];

const some = (count: number, one: string) => (count ? [`${count} ${count === 1 ? one : `${one}s`}`] : []);

/**
 * The inbox in the one table: a row per capture, newest first (decisions 0019
 * and 0060). A row shows the writer's own title, or else their first line,
 * the links and images it holds, and when it was caught; the whole row opens
 * it. Each working folder from a vault's inbox is a group under its own name
 * (0039). `children` is the server's pile streaming in, with its placeholder
 * rows.
 */
export function InboxList({
  cards,
  arrived,
  searched,
  onOpen,
  onAdd,
  onRemove,
  actions,
  opening,
  query,
  now,
  onSort,
  children,
}: {
  /** How the list is sorted. */
  query: ListQuery;
  onSort: (change: ListQuery) => void;
  /** The moment the dates are told from. */
  now: number;
  /** Deletes captures the server has. */
  onRemove?: (items: RowItem | RowItem[]) => void;
  /** What else a row's menu does: filing the capture. */
  actions?: (item: RowItem) => RowAction[];
  cards: Card[];
  /** Whether the server's pile has come, so an empty inbox can say so. */
  arrived: boolean;
  /** What the list is narrowed to, when nothing matches it. */
  searched?: string;
  /** Opens a row in place of following its link, so a capture just made is saved first. */
  onOpen?: (id: string) => void;
  onAdd: () => void;
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  children?: React.ReactNode;
}) {
  // One the server has not taken yet is opened and finished first.
  const removable = (id: string) => !isRetrying(id) && refusalOf(id) === undefined;
  const item = (card: Card): RowItem => ({
    id: card.id,
    href: `/notes/${card.id}`,
    title: captureTitle(card),
    untitled: "Image",
    kind: "Capture",
    note: <CaptureState card={card} opening={opening === card.id} />,
    cells: { holds: [...some(urlsIn(card.body).length, "link"), ...some(card.images.length, "image")].join(", "), added: card.createdAt },
    removable: removable(card.id),
  });
  const tagging = useRowTags({ rows: useMemo(() => [], []) });
  // Loose captures first, then each working folder brought in from a vault's inbox, by name.
  const names = [...new Set(cards.flatMap((card) => card.group ?? []))].sort((a, b) => a.localeCompare(b));
  const sorted = (some: Card[]) => sortRows(some.map(item), inboxColumns, query, "added");
  const sections: RowSection[] = [
    { id: "loose", items: sorted(cards.filter((card) => !card.group)) },
    ...names.map((group, at) => ({ id: `group-${at}`, label: group, icon: "inbox" as const, items: sorted(cards.filter((card) => card.group === group)) })),
  ].filter((section) => section.items.length > 0);

  return (
    <>
      {sections.length > 0 && (
        <DataTable
          label="Inbox"
          sections={sections}
          now={now}
          table={{ list: "inbox", columns: inboxColumns, sorting: { path: "/inbox", query, first: "added" } }}
          onSort={onSort}
          onOpen={onOpen}
          onRemove={onRemove}
          actions={actions}
          opening={opening}
          many={(items) =>
            // Nothing is done to one whose words the server does not have yet.
            items.every((item) => removable(item.id))
              ? [
                  ...tagging.many(items),
                  { id: "delete", label: "Delete", icon: <Trash2Icon aria-hidden="true" />, keys: "Mod-⌫", removes: true, onSelect: () => onRemove?.(items) },
                ]
              : []
          }
        />
      )}
      {tagging.dialog}
      {arrived &&
        !cards.length &&
        (searched ? (
          <ListEmpty action={<ClearSearch />}>Nothing matches “{searched}”.</ListEmpty>
        ) : (
          // The sidebar and the bar both offer New capture with its key, so here the key is only named; a phone shows neither, and gets the button.
          // The page cannot tell an inbox never used from one just emptied, so both get the flower.
          <ListEmpty
            plant="smallFlower"
            action={
              <span className="md:hidden">
                <EmptyAction onClick={onAdd}>New capture</EmptyAction>
              </span>
            }
          >
            Thoughts you catch wait here until you file them.
            <span className="max-md:hidden pointer-coarse:hidden">
              {" "}
              Press <Kbd>N</Kbd> to catch one.
            </span>
          </ListEmpty>
        ))}
      {children}
    </>
  );
}

/**
 * What the writer has to know about a capture, after its title: a save that
 * never can go through, or words set aside for a copy changed elsewhere. A
 * save still on its way is said once for the page, in the bar.
 */
function CaptureState({ card, opening }: { card: Card; opening: boolean }) {
  const refusal = useSyncExternalStore(onRetrying, () => refusalOf(card.id), () => undefined);
  const aside = useSyncExternalStore(onRetrying, () => hasAside(card.id), () => false);
  if (opening) return "Opening…";
  if (refusal) return <span className="text-destructive">{refusal}</span>;
  if (aside) return "Changed in two places. Both are kept. Open it to choose.";
  return null;
}
