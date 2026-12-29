"use client";

import Link from "next/link";

import { iconName, KindIcon } from "@/components/shell/icons";
import { cardsClass, fewCardsClass, heldCardClass } from "@/components/shell/cards-skeleton";
import { clickThrough, type DataTableProps, MoreButton } from "@/components/shell/data-table";
import { type RowItem, useRowArea } from "@/components/shell/row-area";
import { SelectArea, Tick, useTicks } from "@/components/shell/select-area";
import { Card, CardContent, CardFooter, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { sidesGround } from "@/components/shell/sides";
import { cn } from "@/lib/utils";

/**
 * A list as cards (decision 0060), to read its things side by side: each its
 * title, how its own words start, and quiet under them its source and its
 * tags. The groups are the table's, each a heading over a grid in the table's
 * own column. Ticking, the menus and the keys are the table's too.
 */
export function CardGrid({
  label,
  sections,
  many,
  opening,
  pane = false,
  withoutSource = false,
  few = false,
  onOpen,
  onRemove,
  removal,
  actions,
}: Omit<DataTableProps, "now" | "table" | "onSort"> & {
  /** The headings say it. */
  withoutSource?: boolean;
  /** A few cards on a page that is not their list: three across fill its column, and all are one height, so others can take their places and nothing moves. */
  few?: boolean;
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
                sidesGround,
                pane && "lg:top-0",
              )}
            >
              <span className="flex min-w-0 items-center gap-step-2">
                {section.icon && <KindIcon name={section.icon} />}
                <span className="flex min-w-0 items-baseline gap-step-2">
                  <span className="truncate">{section.label}</span>
                  <span className="text-caption font-normal text-muted-foreground tabular-nums">{section.items.length.toLocaleString("en-GB")}</span>
                </span>
              </span>
            </h2>
          )}
          <ul className={few ? fewCardsClass : cardsClass}>
            {section.items.map((item) => (
              // A set column, so a long source is cut at the card's edge and never widens it.
              <li key={item.id} className="grid min-w-0 grid-cols-1">
                <ItemCard item={item} opening={opening === item.id} pickable={many !== undefined} withoutSource={withoutSource} held={few} />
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
      {/* On the card's corners, over none of its words, so nothing makes room for them. */}
      {pickable && <Tick item={item} className="absolute -start-step-2 -top-step-2 z-1 rounded-sm bg-background" />}
      <MoreButton item={item} variant="chip" className="absolute -end-step-1 -top-step-2 z-1 size-6" />
      <CardTitle className="flex items-start gap-step-2">
        <KindIcon name={iconName(item.kind)} className="mt-0.5" />
        <Link
          data-row-link=""
          href={item.href}
          onClick={(event) => follow(event, item.id)}
          title={held ? item.title : undefined}
          className={cn("text-pretty rounded-sm wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring/60", held && "line-clamp-2")}
        >
          {item.title || <span className="text-muted-foreground">{item.untitled ?? "Untitled"}</span>}
        </Link>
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
          {source && (
            <p className="flex items-center gap-step-2">
              <KindIcon name={iconName(String(item.cells?.sourceType ?? ""), "source")} className="size-3.5" />
              <span className="truncate">{source}</span>
            </p>
          )}
          {item.tags && item.tags.length > 0 && (
            <p className="flex items-start gap-step-2">
              <KindIcon name="tag" className="size-3.5" />
              <span className={cn("min-w-0 wrap-anywhere", held ? "line-clamp-1" : "line-clamp-2")}>
              {item.tags.map((tag, at) => (
                <span key={tag.id}>
                  {at > 0 && ", "}
                  <span data-tag={tag.id}>{tag.name}</span>
                </span>
              ))}
              </span>
            </p>
          )}
          {item.note && <p className={cn("empty:hidden", held && "truncate")}>{item.note}</p>}
        </CardFooter>
      )}
    </Card>
  );
}
