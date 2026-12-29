"use client";

import { EllipsisIcon } from "lucide-react";
import Link from "next/link";

import { iconName, KindIcon } from "@/components/shell/icons";
import { RowArea, type RowAreaProps, type RowSection, type RowTag, useRowArea } from "@/components/shell/row-area";
import { Button, buttonVariants } from "@/components/ui/button";
import { MoreButton } from "@/components/shell/data-table";
import { rowSides, sidesGround } from "@/components/shell/sides";
import { cn } from "@/lib/utils";
import { when, whenInFull } from "@/lib/when";

export type { RowAction, RowItem, RowSection, RowTag } from "@/components/shell/row-area";

// About as many letters of tags as the room after the title holds at the caption size.
const tagLetters = 30;

/** The tags a row has room for, whole: the first, the second too if both fit, and how many are left for "+n". */
export function fitTags(tags: RowTag[]): { shown: RowTag[]; more: number } {
  if (!tags.length) return { shown: [], more: 0 };
  const two = tags.length > 1 && tags[0].name.length + tags[1].name.length <= tagLetters;
  const shown = tags.slice(0, two ? 2 : 1);
  return { shown, more: tags.length - shown.length };
}

/**
 * The one list (decisions 0045 and 0060). A section starts with its name and
 * its count on a thin line, and under it each row is a single quiet line,
 * 36px on a computer and 44px under a thumb: a title in the page's own
 * weight and, straight after it, what else there is to say: one quiet fact, a
 * count, a date only where the list is in its order, and its tags, only as
 * many as fit whole. On a phone and in a pane the count or date is at the
 * row's end. The
 * whole row opens it. Up and down move between rows and Enter opens one. A
 * right click, or a held thumb, opens the row's menu at the pointer, or a
 * tag's where it lands on a tag; the "…"
 * opens the same one, in the margin at the row's end, and nothing keeps room
 * for it.
 */
export function Rows({ className, ...props }: RowsProps) {
  return (
    <RowArea
      items={props.sections.flatMap((section) => section.items)}
      onOpen={props.onOpen}
      onRemove={props.onRemove}
      removal={props.removal}
      actions={props.actions}
      current={props.current}
      className={cn("flex flex-col gap-step-6", className)}
    >
      <Sections {...props} />
    </RowArea>
  );
}

type RowsProps = RowAreaProps & {
  /** The list's name, for a screen reader. */
  label: string;
  sections: RowSection[];
  /** The moment the dates are told from, the same on the server and in the browser. */
  now: number;
  /** In a pane on a computer: a row keeps its title and its count or date there, and drops the rest. */
  narrow?: boolean;
  /** In a pane that scrolls by itself on a computer, so its headings stop at the pane's top and not under the bar. */
  pane?: boolean;
  className?: string;
};

function Sections({ label, sections, now, onRemove, removal, current, narrow = false, pane = false }: Omit<RowsProps, "className">) {
  const { openMenu, follow, remove, held } = useRowArea();
  // A list with no dates keeps no column for them.
  const dated = sections.some((section) => section.items.some((item) => item.at));
  return (
    <>
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={section.label ? `rows-${section.id}` : undefined}>
              {section.label && (
                <div
                  className={cn(
                    "sticky top-under-bar z-10 mb-step-1 flex h-row items-center gap-step-2 border-b bg-background",
                    sidesGround,
                    section.top && "max-md:h-touch",
                    pane && "lg:top-0",
                  )}
                >
                  <h2 id={`rows-${section.id}`} className="flex min-w-0 items-center gap-step-2 text-ui font-medium">
                    {section.icon && <KindIcon name={section.icon} />}
                    <span className="truncate">{section.label}</span>
                    <span className="text-caption font-normal text-muted-foreground tabular-nums">{section.items.length.toLocaleString("en-GB")}</span>
                  </h2>
                  {section.top && (section.top.always || section.items.length > section.top.rows) && (
                    <Link
                      href={section.top.href}
                      aria-label={`See all: ${section.label}`}
                      className={cn(buttonVariants({ variant: "muted", size: "line" }), "max-md:-me-step-2 max-md:ms-auto")}
                    >
                      See all
                    </Link>
                  )}
                </div>
              )}
              <ul
                aria-label={section.label && section.label !== label ? `${label}: ${section.label}` : label}
              >
                {section.items.slice(0, section.top?.rows).map((item) => {
                  const tags = fitTags(item.tags ?? []);
                  const menuOpen = held === item.id;
                  if (item.replace !== undefined) {
                    // The row's own box, drawn as the row the keys are on, with its fact still at its end. What went wrong may hang below it, so nothing is clipped.
                    return (
                      <li
                        key={item.id}
                        data-row={item.id}
                        className={cn("relative flex h-touch items-center gap-step-3 rounded-md bg-accent ring-2 ring-ring/60 ring-inset md:h-row", rowSides)}
                      >
                        {item.replace}
                        {!dated && item.end !== undefined && (
                          <span className="shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums">{item.end}</span>
                        )}
                      </li>
                    );
                  }
                  return (
                    <li
                      key={item.id}
                      data-row={item.id}
                      data-held={menuOpen || undefined}
                      data-current={current === item.id || undefined}
                      className={cn(
                        "group/reveal relative flex h-touch items-center gap-step-3 rounded-md [content-visibility:auto]",
                        rowSides,
                        "pointer-coarse:select-none pointer-fine:hover:bg-accent has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-inset data-current:bg-accent data-held:bg-accent md:h-row",
                        // A narrow column gives a title a second line, not a cut.
                        narrow && "lg:max-[100rem]:h-auto lg:max-[100rem]:min-h-row lg:max-[100rem]:py-step-2",
                      )}
                    >
                      <span className="sr-only">{item.kind}:</span>
                      <KindIcon name={iconName(item.kind)} className="-me-step-1" />
                      {/* Stretched over the row, so a click anywhere on it, or Enter, opens it. */}
                      <Link
                        data-row-link=""
                        href={item.href}
                        aria-current={current === item.id || undefined}
                        title={item.title || undefined}
                        onClick={(event) => follow(event, item.id)}
                        className={cn(
                          "min-w-0 truncate text-ui outline-none after:absolute after:inset-0",
                          narrow && "lg:max-[100rem]:line-clamp-2 lg:max-[100rem]:whitespace-normal",
                        )}
                      >
                        {item.title || <span className="text-muted-foreground">{item.untitled ?? "Untitled"}</span>}
                      </Link>
                      {item.note && <span className="min-w-0 shrink-0 text-caption text-muted-foreground empty:hidden">{item.note}</span>}
                      {item.meta && (
                        <span className={cn("min-w-0 shrink-[1000] truncate text-caption text-muted-foreground max-md:hidden", narrow && "lg:hidden")}>
                          {item.meta}
                        </span>
                      )}
                      {/* On a computer it comes last, so the rest stays by the title. */}
                      <span className={cn("min-w-0 flex-1", !narrow && "md:order-2")} />
                      {tags.shown.length > 0 && !narrow && (
                        <span className="hidden max-w-72 shrink-0 items-center gap-step-3 overflow-hidden lg:order-1 lg:flex">
                          {tags.shown.map((tag) => (
                            <span key={tag.id} data-tag={tag.id} className="truncate text-caption text-muted-foreground/75">
                              {tag.name}
                            </span>
                          ))}
                          {tags.more > 0 && (
                            <span
                              title={item.tags!.slice(tags.shown.length).map((tag) => tag.name).join(", ")}
                              className="relative z-10 shrink-0 text-caption text-muted-foreground/75 tabular-nums"
                            >
                              +{tags.more}
                              <span className="sr-only"> more tags</span>
                            </span>
                          )}
                        </span>
                      )}
                      {!dated && item.end !== undefined && (
                        <span className="shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums">
                          {item.end}
                        </span>
                      )}
                      {dated && (
                        <time
                          dateTime={item.at}
                          title={item.at ? whenInFull(item.at) : undefined}
                          suppressHydrationWarning
                          className="shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums"
                        >
                          {item.at ? when(item.at, now) : ""}
                        </time>
                      )}
                      {/* In the page's margin, under a pointer or the cursor. */}
                      <MoreButton item={item} className="absolute end-0 top-1/2 z-10 size-6 -translate-y-1/2 max-md:hidden pointer-coarse:hidden" />
                      {/* Where this is what the list is for, it is always there, and nobody has to look for it in the menu. */}
                      {item.removable && onRemove && removal?.plain && (
                        <Button
                          type="button"
                          variant="quiet"
                          size="icon-bar"
                          thumb
                          aria-label={`${removal.label} ${item.title || "this"}`}
                          title={removal.label}
                          className="relative z-10 -me-step-2 md:order-3 max-md:-ms-step-3 max-md:me-0"
                          onClick={() => remove(item)}
                        >
                          {removal.icon}
                        </Button>
                      )}
                      {/* Under a thumb there is no hover, and a phone's margin has no room: there it is always in the row, quiet, a thumb wide. */}
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon-tap"
                        aria-label={`More for ${item.title || "this"}`}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        className="relative z-10 -ms-step-3 md:order-3 md:pointer-fine:hidden"
                        onClick={(event) => openMenu(item, event.currentTarget)}
                      >
                        <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
    </>
  );
}

/** A list's place while it loads: rows of the height and shape they will have, held still. `heading` is for a list in groups. */
export function RowsSkeleton({ rows = 14, heading = false }: { rows?: number; heading?: boolean }) {
  const widths = ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-2/5", "w-1/4", "w-1/2"];
  return (
    <div aria-hidden="true">
      {heading && (
        <div className="mb-step-1 flex h-row items-center border-b">
          <div className="h-3.5 w-20 rounded-md bg-muted" />
        </div>
      )}
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex h-touch items-center md:h-row">
          <div className={cn("h-3.5 rounded-md bg-muted", widths[row % widths.length])} />
        </div>
      ))}
    </div>
  );
}
