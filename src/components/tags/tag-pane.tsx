"use client";

import { ArrowLeftIcon, ChevronLeftIcon, EllipsisIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createContext, use, useEffect, useMemo, useRef, useState } from "react";

import { KindIcon } from "@/components/shell/icons";
import { type NoteRow, NoteRows, type NoteSection } from "@/components/library/note-rows";
import { NoteWords } from "@/components/library/note-words";
import type { PickedTag } from "@/components/library/tag-dialog";
import { CardsFrame } from "@/components/shell/cards-frame";
import { TableSkeleton } from "@/components/shell/data-table";
import { DisplayMenu, type ListChoice } from "@/components/shell/list-controls";
import { ListEmpty } from "@/components/shell/list-empty";
import { linkActions, MenuButton, type MenuGroups } from "@/components/shell/menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { TableColumn } from "@/lib/list-columns";
import type { ListQuery } from "@/lib/list-query";
import { sortRows } from "@/lib/sort-rows";
import { cn } from "@/lib/utils";

const columns: TableColumn[] = [
  { id: "source", label: "Source", wide: true, sort: "source" },
  { id: "tags", label: "Other tags", as: "tags" },
  { id: "edited", label: "Last edited", as: "date", sort: "edited", falls: true },
];

const kindColumn: TableColumn = { id: "kind", label: "Kind" };

const group: ListChoice = {
  key: "group",
  label: "Group",
  choices: [
    { value: "kind", label: "Kind" },
    { value: "source", label: "Source" },
  ],
};

/** The same rows under each source they came from, by its name, and the rest last. */
function bySource(sections: NoteSection[]): NoteSection[] {
  const under = new Map<string, NoteRow[]>();
  for (const row of sections.flatMap((section) => section.items)) {
    const source = String(row.cells?.source ?? "").trim();
    under.set(source, [...(under.get(source) ?? []), row]);
  }
  return [...under]
    .sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b))
    .map(([source, items]) => ({ id: `source-${source}`, label: source || "No source", icon: "source" as const, items }));
}

const sort: ListChoice = {
  key: "sort",
  label: "Sort",
  choices: [
    { value: "title", label: "Title" },
    { value: "source", label: "Source" },
    { value: "edited", label: "Last edited" },
  ],
};

// An essay written in Hone has steps, not one text to read here: it opens on its own page.
const isPiece = (row: NoteRow) => row.href.startsWith("/pieces/");

/** What can be done to a tag, as its row in the list beside the pane offers it. */
export const TagMenuContext = createContext<(id: string) => MenuGroups>(() => []);

const headClass = "flex h-bar shrink-0 items-center gap-step-2 border-b max-lg:-mt-step-2 max-lg:mb-step-4 lg:ps-step-5 lg:pe-step-4";
const bodyClass = "flex min-h-0 flex-1 flex-col lg:overflow-y-auto lg:overscroll-contain";

/**
 * What a tag is on, beside the list of tags (decision 0060): everything under
 * it, by kind. Picking one reads it here, with the way back to the rest and
 * the way to its own page, so the writer never leaves the tag to look.
 */
export function TagPane({
  tag,
  sections,
  now,
  tags,
  essays,
  hidden,
  cards,
}: {
  tag: PickedTag;
  sections: NoteSection[];
  now: number;
  tags: PickedTag[];
  essays: { id: string; claim: string }[];
  /** The columns the writer has hidden, as the server read them. */
  hidden: string[];
  /** Whether they see them as cards, as the server read it. */
  cards: boolean;
}) {
  const reading = useSearchParams().get("note");
  const rows = sections.flatMap((section) => section.items);
  const row = rows.find((one) => one.id === reading && !isPiece(one));
  const router = useRouter();
  const [query, setQuery] = useState<ListQuery>({});
  const change = (next: ListQuery) => setQuery((now) => ({ ...now, ...next }));
  const grouped = query.group === "source";
  const shownColumns = grouped ? [kindColumn, ...columns.slice(1)] : columns;
  const sorted = useMemo(() => (query.group ? bySource(sections) : sections).map((section) => ({ ...section, items: sortRows(section.items, columns, query, "title") })), [query, sections]);
  const groups = use(TagMenuContext)(tag.id);
  const pane = useRef<HTMLDivElement>(null);

  // Next keeps the address and `useSearchParams` in step with these, with nothing read again from the server.
  const show = (note?: string) => window.history.pushState(null, "", `/tags/${tag.id}${note ? `?note=${note}` : ""}`);

  // The cursor goes into the note, and back to the row it was opened from.
  const last = useRef<string | null>(null);
  const open = row?.id ?? null;
  useEffect(() => {
    if (open) pane.current?.querySelector<HTMLElement>("[data-back]")?.focus({ preventScroll: true });
    else if (last.current) pane.current?.querySelector<HTMLElement>(`[data-row="${last.current}"] a[data-row-link]`)?.focus();
    last.current = open;
  }, [open]);

  return (
    <div
      ref={pane}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || !row) return;
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        show();
      }}
    >
      {row ? (
        <ReadHead tag={tag} row={row} onBack={() => show()} />
      ) : (
        <div className={headClass}>
          <Link href="/tags" aria-label="Back to Tags" className={cn(buttonVariants({ variant: "muted", size: "icon-bar" }), "-ms-step-2 lg:hidden")}>
            <ChevronLeftIcon aria-hidden="true" strokeWidth={1.5} />
          </Link>
          <KindIcon name="tag" />
          <h2 className="min-w-0 truncate text-title">{tag.name}</h2>
          <span className="text-ui text-muted-foreground tabular-nums">{rows.length.toLocaleString("en-GB")}</span>
          <span className="flex-1" />
          {rows.length > 0 && (
            <DisplayMenu query={query} group={group} sort={sort} columns={{ list: "tagged", columns: shownColumns }} cards onChange={change} onReset={query.group || query.sort || query.order ? () => setQuery({}) : undefined} />
          )}
          <MenuButton
            label={`More for ${tag.name}`}
            groups={groups}
            trigger={
              <Button variant="muted" size="icon-bar" aria-label={`More for ${tag.name}`}>
                <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
              </Button>
            }
          />
        </div>
      )}
      {row && (
        <div key={row.id} role="region" aria-label={row.title || "Untitled"} tabIndex={0} className={cn(bodyClass, "outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset")}>
          <NoteWords row={row} />
        </div>
      )}
      {/* Kept while one of them is read, so an undo on offer stays on offer. */}
      <div hidden={row !== undefined} className={cn(!row && bodyClass, "lg:px-step-5 lg:pb-step-6")}>
        {rows.length ? (
          <NoteRows
            label={`Tagged ${tag.name}`}
            pane
            sections={sorted}
            now={now}
            tags={tags}
            essays={essays}
            onOpen={(id) => {
              const piece = rows.find((one) => one.id === id && isPiece(one));
              if (piece) router.push(piece.href);
              else show(id);
            }}
            table={{ list: "tagged", columns: shownColumns, hidden, cards: { sent: cards, bySource: grouped }, sorting: { path: `/tags/${tag.id}`, query, first: "title" } }}
            onSort={change}
          />
        ) : (
          <ListEmpty>Nothing has this tag yet. Add it from a primitive’s own page.</ListEmpty>
        )}
      </div>
    </div>
  );
}

function ReadHead({ tag, row, onBack }: { tag: PickedTag; row: NoteRow; onBack: () => void }) {
  return (
    <div className={headClass}>
      <Button data-back="" variant="outline" size="sm" aria-label={`Back to ${tag.name}`} className="max-md:h-touch" onClick={onBack}>
        <ArrowLeftIcon aria-hidden="true" strokeWidth={1.5} />
        Back
      </Button>
      <KindIcon name="tag" className="ms-step-1" />
      <h2 className="min-w-0 truncate text-title">{tag.name}</h2>
      <span className="flex-1" />
      <Link href={row.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
        Open
      </Link>
      <MenuButton
        label={`More for ${row.title || "this"}`}
        groups={[linkActions(row.href)]}
        trigger={
          <Button variant="muted" size="icon-bar" aria-label={`More for ${row.title || "this"}`}>
            <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
          </Button>
        }
      />
    </div>
  );
}

/** The pane with no tag picked. */
export function NoTagPane() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={headClass}>
        <h2 className="text-title text-muted-foreground">No tag picked</h2>
      </div>
      <div className={cn(bodyClass, "lg:px-step-5")}>
        <ListEmpty>Pick a tag to see what it is on.</ListEmpty>
      </div>
    </div>
  );
}

/** The pane while what is in it is read. */
export function TagPaneSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className={headClass}>
        <Skeleton className="h-5 w-32" />
      </div>
      <div className={cn(bodyClass, "lg:px-step-5")}>
        <CardsFrame list="tagged">
          <TableSkeleton heading />
        </CardsFrame>
      </div>
    </div>
  );
}
