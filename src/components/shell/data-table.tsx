"use client";

import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon } from "lucide-react";
import Link from "next/link";

import { iconName, KindIcon } from "@/components/shell/icons";
import { type RowAreaProps, type RowItem, type RowSection, type RowTag, useRowArea } from "@/components/shell/row-area";
import { type ManyActions, SelectArea, Tick, TickAll, useTicks } from "@/components/shell/select-area";
import { CardsSkeleton } from "@/components/shell/cards-skeleton";
import { useHiddenColumns } from "@/components/shell/use-columns";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { TableColumn } from "@/lib/list-columns";
import { listHref, type ListQuery, reversed } from "@/lib/list-query";
import { cn } from "@/lib/utils";
import { when, whenInFull } from "@/lib/when";

/** How a list is laid out as a table. Plain data, so a page read on the server can say it. */
export type TableSpec = {
  /** The name its hidden columns are remembered under. */
  list: string;
  columns: TableColumn[];
  /** The columns hidden when the server read the page. */
  hidden?: string[];
  /** The list can be seen as cards too: whether it was when the server read the page, and whether its headings say the source. */
  cards?: { sent: boolean; bySource?: boolean };
  /** The list's own sort, the one its Display menu sets. Left out where the order is the view. */
  sorting?: {
    path: string;
    query: ListQuery;
    /** The sort an address without one means. */
    first: string;
  };
};

// Each column's width by what it holds; the title takes the rest.
const widths = {
  words: "w-px @lg:w-28 @[60rem]:w-32",
  wide: "w-px @[52rem]:w-36 @[60rem]:w-52",
  tags: "w-px @[52rem]:w-36 @[60rem]:w-56",
  count: "w-px @lg:w-24",
  date: "w-px @lg:w-24 @[60rem]:w-28",
};
const kindOf = (column: TableColumn) => column.as ?? (column.wide ? "wide" : "words");
// Sources and tags are the first to go where there is no room; under that a row is its title and one quiet line.
const foldOf = (column: TableColumn) => (column.wide || column.as === "tags" ? "medium" : "narrow");
const alignOf = (column: TableColumn) => (column.as === "count" || column.as === "date" ? "end" : "start");

/** A box to tick stands outside the words, in the page's margin. A phone has none: it is there only while rows are ticked, in room they make. */
const inMargin = "absolute inset-y-0 md:end-full md:w-step-5 max-md:start-0";

// A column closed for want of room is still a pixel wide, as the "…" column is under a pointer: a fixed table reads none
// as "share what is left". The last words of a row run on over the pixels after them, to end where the page does.
const reach = "relative z-1 block md:pointer-fine:me-(--past) md:pointer-fine:@max-[52rem]:me-(--past-medium) md:pointer-fine:@max-lg:me-(--past-narrow)";

/** How far the words of the column at `at` run on, in a wide table and in a folded one. The title is at -1. */
function past(columns: TableColumn[], at: number): React.CSSProperties {
  const px = (last: number) => `${last === at ? at - columns.length : 0}px`;
  return {
    "--past": px(columns.length - 1),
    "--past-medium": px(columns.findLastIndex((column) => foldOf(column) === "narrow")),
    "--past-narrow": px(-1),
  } as React.CSSProperties;
}

const titleColumn: TableColumn = { id: "title", label: "Title", sort: "title" };

/** What a row says under its title where there is no room for columns: its words, which can be cut, and its date, which is not. */
function brief(item: RowItem, columns: TableColumn[], now: number): { words: string; date: string } {
  const said = (dates: boolean) => columns
    .flatMap((column) => {
      if ((column.as === "date") !== dates) return [];
      const value = column.as === "tags" ? item.tags?.map((tag) => tag.name).join(", ") : item.cells?.[column.id];
      if (!value) return [];
      if (column.as === "date") return [when(String(value), now)];
      if (column.as === "count") return [`${Number(value).toLocaleString("en-GB")} ${value === 1 ? column.label.toLowerCase().replace(/s$/, "") : column.label.toLowerCase()}`];
      return [String(value)];
    })
    .join(" · ");
  return { words: said(false), date: said(true) };
}

export type DataTableProps = RowAreaProps & {
  /** The table's name, for a screen reader. */
  label: string;
  sections: RowSection[];
  /** The moment the dates are told from, the same on the server and in the browser. */
  now: number;
  table: TableSpec;
  /** For a list kept in the browser: called with the sort a heading asks for in place of going to its address. */
  onSort?: (change: ListQuery) => void;
  /** What can be done to several rows at once. Without it none can be ticked. */
  many?: ManyActions;
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  /** In a pane that scrolls by itself on a computer, so its headings stop at the pane's top and not under the bar. */
  pane?: boolean;
};

/**
 * The one table (decision 0060), for every list of the library. A quiet row
 * names the columns and stays at the top; a click on one sorts by it, as the
 * Display menu does, and again turns the order about. A group's name spans
 * the table over its rows. A row is one line: its title in the page's own
 * weight, then its details, quieter, each under its column, numbers and dates
 * at the right. Its first words start and its last end where the page's own do:
 * the boxes to tick and the "…" come up in the margins, outside them. Too narrow for columns, a row is its title over one
 * quiet line, and nothing scrolls sideways.
 */
export function DataTable({ sections, many, onOpen, onRemove, removal, actions, ...props }: DataTableProps) {
  return (
    <SelectArea
      items={sections.flatMap((section) => section.items)}
      many={many}
      onOpen={onOpen}
      onRemove={onRemove}
      removal={removal}
      actions={actions}
      className="@container"
    >
      <Body sections={sections} pickable={many !== undefined} {...props} />
    </SelectArea>
  );
}

function Body({
  label,
  sections,
  now,
  table,
  onSort,
  opening,
  pane = false,
  pickable,
}: Pick<DataTableProps, "label" | "sections" | "now" | "table" | "onSort" | "opening" | "pane"> & { pickable: boolean }) {
  const hidden = useHiddenColumns(table.list, table.hidden);
  const columns = table.columns.filter((column) => !hidden.includes(column.id));
  const ticking = useTicks().ticked.size > 0;
  const top = pane ? "lg:top-0" : "";
  return (
    <Table layout="fixed" aria-label={label}>
      <colgroup>
        <col />
        {columns.map((column) => (
          <col key={column.id} className={widths[kindOf(column)]} />
        ))}
        {/* The "…", in the page's margin under a pointer. A phone and a thumb have it always, with room of its own. */}
        <col className="w-10 md:pointer-fine:w-px" />
      </colgroup>
      <TableHeader className="@max-lg:hidden">
        <TableRow variant="still" className="group/reveal">
          {[titleColumn, ...columns].map((column, at) => (
            <ColumnHead
              key={column.id}
              // Each stands over the next, which has a ground of its own and would cover the end of its name.
              style={{ ...past(columns, at - 1), zIndex: 10 + columns.length + 1 - at }}
              column={column}
              sorting={table.sorting}
              onSort={onSort}
              pad={column !== titleColumn ? "before" : ticking ? "ticking" : "none"}
              tick={column === titleColumn && pickable && sections.some((section) => section.items.length > 0) && <TickAll className={inMargin} />}
              className={cn("sticky top-under-bar", top)}
            />
          ))}
          <TableHead variant="column" pad="none" className={cn("sticky top-under-bar", top)} />
        </TableRow>
      </TableHeader>
      {sections.map((section) => (
        <TableBody key={section.id}>
          {section.label && (
            <TableRow variant="still" data-moves="still">
              <TableHead
                variant="section"
                scope="rowgroup"
                colSpan={columns.length + 2}
                className={cn(
                  "sticky top-under-bar @lg:top-[calc(var(--spacing-under-bar)+var(--spacing-row))]",
                  pane && "lg:top-0 lg:@lg:top-row",
                )}
              >
                <h2 className="flex items-baseline gap-step-2 pb-step-2">
                  {section.icon && <KindIcon name={section.icon} className="self-center" />}
                  <span className="truncate">{section.label}</span>
                  <span className="text-caption font-normal text-muted-foreground tabular-nums">{section.items.length.toLocaleString("en-GB")}</span>
                </h2>
              </TableHead>
            </TableRow>
          )}
          {section.items.map((item) => (
            <ItemRow key={item.id} item={item} columns={columns} now={now} opening={opening === item.id} pickable={pickable} />
          ))}
        </TableBody>
      ))}
    </Table>
  );
}

/** A column's name. Where the list can be sorted by it, a press does. */
function ColumnHead({
  column,
  sorting,
  onSort,
  pad,
  tick,
  className,
  style,
}: {
  column: TableColumn;
  sorting: TableSpec["sorting"];
  onSort?: (change: ListQuery) => void;
  pad: "none" | "before" | "ticking";
  /** The box over the rows' own. */
  tick?: React.ReactNode;
  className?: string;
  style: React.CSSProperties;
}) {
  const align = alignOf(column);
  const fold = column === titleColumn ? "never" : foldOf(column);
  if (!sorting || !column.sort) {
    return (
      <TableHead variant="column" scope="col" textAlign={align} fold={fold} pad={pad} className={className} style={style}>
        {tick}
        <span className={reach}>{column.label}</span>
      </TableHead>
    );
  }
  const { path, query, first } = sorting;
  const on = (query.sort ?? first) === column.sort;
  const about = query.order === reversed;
  const falling = Boolean(column.falls) !== about;
  const change: ListQuery = on
    ? { order: about ? undefined : reversed }
    : { sort: column.sort === first ? undefined : column.sort, order: undefined };
  const words = (
    <>
      {column.label}
      {on && (falling ? <ArrowDownIcon aria-hidden="true" /> : <ArrowUpIcon aria-hidden="true" />)}
    </>
  );
  // Its words stand over the column's, so the button's own room is taken back at that side.
  const shape = align === "end" ? "-me-step-2 flex-row-reverse" : "-ms-step-2";
  return (
    <TableHead variant="column" scope="col" textAlign={align} fold={fold} pad={pad} aria-sort={on ? (falling ? "descending" : "ascending") : undefined} className={className} style={style}>
      {tick}
      <span className={reach}>
        {onSort ? (
          <Button type="button" variant="sort" size="xs" data-on={on || undefined} className={shape} onClick={() => onSort(change)}>
            {words}
          </Button>
        ) : (
          <Button
            variant="sort"
            size="xs"
            data-on={on || undefined}
            className={shape}
            nativeButton={false}
            render={<Link href={listHref(path, query, change)} replace scroll={false} />}
          >
            {words}
          </Button>
        )}
      </span>
    </TableHead>
  );
}

/** A click on a row's empty part, or on one of its details, is a click on its title. */
export function clickThrough(event: React.MouseEvent<HTMLElement>) {
  const target = event.target as Element;
  if (event.defaultPrevented || target.closest("a, button, input, label, [role=checkbox]")) return;
  if (window.getSelection()?.toString()) return;
  const { ctrlKey, metaKey, shiftKey } = event;
  event.currentTarget
    .querySelector("a[data-row-link]")
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1, ctrlKey, metaKey, shiftKey }));
}

/** The "…" of a row: there on the row pointed at or holding the cursor, and always under a thumb. */
export function MoreButton({ item, variant = "row", className }: { item: RowItem; variant?: "row" | "chip"; className?: string }) {
  const { openMenu, held } = useRowArea();
  return (
    <Button
      type="button"
      variant={variant}
      size="icon-sm"
      reveal
      thumb
      aria-label={`More for ${item.title || item.untitled || "this"}`}
      aria-haspopup="menu"
      aria-expanded={held === item.id}
      title="More"
      className={cn("relative", className)}
      onClick={(event) => openMenu(item, event.currentTarget)}
    >
      <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
    </Button>
  );
}

function ItemRow({ item, columns, now, opening, pickable }: { item: RowItem; columns: TableColumn[]; now: number; opening: boolean; pickable: boolean }) {
  const { follow, held } = useRowArea();
  const { ticked } = useTicks();
  const under = brief(item, columns, now);
  return (
    <TableRow
      variant="item"
      data-row={item.id}
      data-held={held === item.id || opening || undefined}
      data-ticked={ticked.has(item.id) || undefined}
      aria-busy={opening || undefined}
      className="group/reveal pointer-coarse:select-none"
      onClick={clickThrough}
    >
      <TableCell size="item" tone="title" pad={ticked.size ? "ticking" : "none"} style={past(columns, -1)}>
        {pickable && <Tick item={item} className={inMargin} />}
        <span className={cn(reach, "flex min-w-0 items-center gap-step-3 @max-lg:pt-step-2")}>
          {/* The icon stands on the page's one edge, and the title one slot in from it. */}
          <KindIcon name={iconName(item.kind)} className="-me-step-1" />
          <Link
            data-row-link=""
            href={item.href}
            title={item.title || undefined}
            onClick={(event) => follow(event, item.id)}
            className="min-w-0 truncate rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            {item.title || <span className="text-muted-foreground">{item.untitled ?? "Untitled"}</span>}
          </Link>
          {item.note && <span className="min-w-0 shrink-0 text-caption text-muted-foreground empty:hidden">{item.note}</span>}
        </span>
        <span className={cn(reach, "flex min-h-4 pb-step-2 ps-step-5 text-caption text-muted-foreground tabular-nums @lg:hidden")}>
          <span className="min-w-0 truncate">{under.words}</span>
          <span suppressHydrationWarning className="shrink-0 whitespace-pre">
            {under.words && under.date ? ` · ${under.date}` : under.date}
          </span>
        </span>
      </TableCell>
      {columns.map((column, at) => (
        <TableCell key={column.id} size="item" tone="detail" textAlign={alignOf(column)} fold={foldOf(column)} pad="before" style={past(columns, at)}>
          <span className={reach}>
            <Detail column={column} item={item} now={now} />
          </span>
        </TableCell>
      ))}
      <TableCell size="item" tone="detail" textAlign="end" pad="none">
        <MoreButton item={item} className="md:pointer-fine:absolute md:pointer-fine:start-full md:pointer-fine:top-1/2 md:pointer-fine:size-6 md:pointer-fine:-translate-y-1/2" />
      </TableCell>
    </TableRow>
  );
}

function Detail({ column, item, now }: { column: TableColumn; item: RowItem; now: number }) {
  if (column.as === "tags") return <TagWords tags={item.tags ?? []} />;
  const value = item.cells?.[column.id];
  if (column.as === "date") {
    return (
      <time dateTime={value ? String(value) : undefined} title={value ? whenInFull(String(value)) : undefined} suppressHydrationWarning>
        {value ? when(String(value), now) : ""}
      </time>
    );
  }
  if (column.as === "count") return <span>{value ? Number(value).toLocaleString("en-GB") : ""}</span>;
  return (
    <span className="block truncate" title={value ? String(value) : undefined}>
      {value}
    </span>
  );
}

/** A row's tags, as many as the column holds, each with a menu of its own. */
function TagWords({ tags }: { tags: RowTag[] }) {
  return (
    <span className="block truncate" title={tags.map((tag) => tag.name).join(", ") || undefined}>
      {tags.map((tag, at) => (
        <span key={tag.id}>
          {at > 0 && ", "}
          <span data-tag={tag.id}>{tag.name}</span>
        </span>
      ))}
    </span>
  );
}

/** A table's place while it loads: its headings' line and rows of the height they will have. `heading` is for one in groups. */
export function TableSkeleton({ rows = 14, heading = false }: { rows?: number; heading?: boolean }) {
  const widths = ["w-2/5", "w-1/3", "w-1/4", "w-2/5", "w-1/3", "w-1/5", "w-1/3"];
  return (
    <>
    <CardsSkeleton className="hidden in-data-cards:block" />
    <div aria-hidden="true" className="@container in-data-cards:hidden">
      <div className="h-row border-b @max-lg:hidden" />
      {heading && (
        <div className="flex h-11 items-end border-b pb-step-3">
          <div className="h-3.5 w-20 rounded-md bg-muted" />
        </div>
      )}
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex h-14 items-center border-b border-border/50 @lg:h-row pointer-coarse:@lg:h-touch">
          <div className={cn("h-3.5 rounded-md bg-muted", widths[row % widths.length])} />
        </div>
      ))}
    </div>
    </>
  );
}
