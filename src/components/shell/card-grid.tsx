"use client";

import Link from "next/link";

import { cardsClass, fewCardsClass, heldCardClass } from "@/components/shell/cards-skeleton";
import { clickThrough, type DataTableProps, MoreButton } from "@/components/shell/data-table";
import { type RowItem, useRowArea } from "@/components/shell/row-area";
import { SelectArea, Tick, useTicks } from "@/components/shell/select-area";
import { Card, CardContent, CardFooter, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * A list as cards (decision 0060), to read its things side by side: each its
 * title, how its own words start, and quiet under them its source and its
 * tags. The groups are the table's, each a heading over a grid as wide as the
 * page. Ticking, the menus and the keys are the table's too.
 */
export function CardGrid({
  label,
  sections,
  many,
  opening,
  pane = false,
  withoutSource = false,
  few = false,
  held = false,
  onOpen,
  onRemove,
  removal,
  actions,
}: Omit<DataTableProps, "now" | "table" | "onSort"> & {
  /** The headings say it. */
  withoutSource?: boolean;
  /** A few cards on a page that is not their list: three across fill its column. */
  few?: boolean;
  /** Every card one height whatever it says, so others can take their places and nothing moves. */
  held?: boolean;
}) {
  return (
    <SelectArea
      items={sections.flatMap((section) => section.items)}
      many={many}
      onOpen={onOpen}
      onRemove={onRemove}
      removal={removal}
      actions={actions}
      className="@container flex flex-col gap-step-6 pt-step-2"
    >
      {sections.map((section) => (
        <section key={section.id} aria-label={section.label ?? label}>
          {section.label && (
            <h2
              className={cn(
                "sticky top-under-bar z-10 mb-step-4 flex h-11 items-end gap-step-2 border-b bg-background pb-step-2 text-ui font-medium",
                pane && "lg:top-0",
              )}
            >
              <span className="truncate">{section.label}</span>
              <span className="text-caption font-normal text-muted-foreground tabular-nums">{section.items.length.toLocaleString("en-GB")}</span>
            </h2>
          )}
          <ul className={few ? fewCardsClass : cardsClass}>
            {section.items.map((item) => (
              // A set column, so a long source is cut at the card's edge and never widens it.
              <li key={item.id} className="grid min-w-0 grid-cols-1">
                <ItemCard item={item} opening={opening === item.id} pickable={many !== undefined} withoutSource={withoutSource} held={held} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </SelectArea>
  );
}

function ItemCard({ item, opening, pickable, withoutSource, held }: { item: RowItem; opening: boolean; pickable: boolean; withoutSource: boolean; held: boolean }) {
  const { follow, held: menuOf } = useRowArea();
  const { ticked } = useTicks();
  const source = withoutSource ? null : item.cells?.source;
  return (
    <Card
      variant="item"
      data-row={item.id}
      data-held={menuOf === item.id || opening || undefined}
      data-ticked={ticked.has(item.id) || undefined}
      aria-busy={opening || undefined}
      className={cn("group/reveal pointer-coarse:select-none", held && heldCardClass)}
      onClick={clickThrough}
    >
      <CardTitle className="flex items-start gap-step-2">
        <Link
          data-row-link=""
          href={item.href}
          onClick={(event) => follow(event, item.id)}
          title={held ? item.title : undefined}
          className={cn("min-w-0 flex-1 text-pretty rounded-sm wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring/60", held && "line-clamp-2")}
        >
          {item.title || <span className="text-muted-foreground">{item.untitled ?? "Untitled"}</span>}
        </Link>
        {/* Their room is always kept, so a title breaks in the same place when they come. */}
        <span className="-me-step-2 -mt-step-1 flex shrink-0 items-center gap-step-1">
          {pickable && <Tick item={item} className={cn(!ticked.size && "max-md:hidden")} />}
          <MoreButton item={item} />
        </span>
      </CardTitle>
      {item.words !== null && item.words !== "" && (
        <CardContent>
          {item.words === undefined ? (
            <span aria-hidden="true" className="flex flex-col gap-step-2 py-step-1">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-3/4" />
            </span>
          ) : (
            <p className={cn("text-pretty wrap-anywhere", held ? "line-clamp-4" : "line-clamp-8")}>{item.words}</p>
          )}
        </CardContent>
      )}
      {(source || item.tags?.length || item.note) && (
        <CardFooter className="flex flex-col gap-step-1">
          {source && <p className="truncate">{source}</p>}
          {item.tags && item.tags.length > 0 && (
            <p className={cn("wrap-anywhere", held ? "line-clamp-1" : "line-clamp-2")}>
              {item.tags.map((tag, at) => (
                <span key={tag.id}>
                  {at > 0 && ", "}
                  <span data-tag={tag.id}>{tag.name}</span>
                </span>
              ))}
            </p>
          )}
          {item.note && <p className="empty:hidden">{item.note}</p>}
        </CardFooter>
      )}
    </Card>
  );
}
