"use client";

import { CopyIcon, CornerDownLeftIcon, EllipsisIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Keys } from "@/components/command-menu/keys";
import { showStatus } from "@/components/shell/bar-status";
import { Mark, type MarkOf } from "@/components/shell/mark";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { when, whenInFull } from "@/lib/when";

export type RowTag = { id: string; name: string };

/** One thing in a list, as every list in Hone shows it. */
export type RowItem = {
  id: string;
  href: string;
  title: string;
  /** Said quietly in place of a title that is empty. */
  untitled?: string;
  /** What it is, drawn as the graph draws it. */
  mark: MarkOf;
  /** What it is, in a word, for a screen reader. */
  kind: string;
  /** One quiet fact beside the title: where it came from, how far along it is. */
  meta?: React.ReactNode;
  tags?: RowTag[];
  /** When it was last changed. */
  at?: string;
  /** Whether Delete is offered. */
  removable?: boolean;
};

export type RowSection = { id: string; label?: string; items: RowItem[] };

/** Which of the columns a list has. A list's rows all have the same ones, so they line up down the page. */
export type RowColumns = { meta?: boolean; tags?: boolean };

const metaWidth = "w-36";
const tagsWidth = "w-64";
const whenWidth = "w-20";

function modKey(event: React.KeyboardEvent) {
  return (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
}

/**
 * The one list (decision 0044). Each row is a single line, 36px on a computer
 * and 44px under a thumb: the mark of what it is, its title, then fixed
 * columns for one quiet fact, at most two tags and when it changed. The whole
 * row opens it. Up and down move between rows and Enter opens one. A row's
 * actions come up at its right end under the pointer or the cursor, and all
 * of them are in its menu, which a right click opens too, and on a phone a
 * thumb held on the row.
 */
export function Rows({
  label,
  sections,
  now,
  columns = {},
  onOpen,
  onRemove,
  opening,
  className,
}: {
  /** The list's name, for a screen reader. */
  label: string;
  sections: RowSection[];
  /** The moment the dates are told from, the same on the server and in the browser. */
  now: number;
  columns?: RowColumns;
  /** Opens a row in place of following its link. */
  onOpen?: (id: string) => void;
  /** Deletes a row marked removable. */
  onRemove?: (item: RowItem) => void;
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ item: RowItem; anchor: HTMLElement } | null>(null);
  const [open, setOpen] = useState(false);
  // A thumb held on a row opens its menu, as a right click does; the lift that follows opens nothing.
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);

  const links = () => [...(list.current?.querySelectorAll<HTMLAnchorElement>("a[data-row-link]") ?? [])];
  const itemOf = (element: Element | null) => {
    const id = element?.closest("[data-row]")?.getAttribute("data-row");
    return sections.flatMap((section) => section.items).find((item) => item.id === id);
  };

  function openMenu(item: RowItem, anchor: HTMLElement) {
    setMenu({ item, anchor });
    setOpen(true);
  }

  function follow(event: React.MouseEvent, id: string) {
    // A new tab or window follows the link as it is.
    if (!onOpen || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(id);
  }

  async function copy(item: RowItem) {
    try {
      await navigator.clipboard.writeText(new URL(item.href, location.origin).href);
      showStatus({ message: "Link copied" });
    } catch {
      showStatus({ message: "The link could not be copied.", tone: "error" });
    }
    setTimeout(() => showStatus(null), 2000);
  }

  return (
    <div
      ref={list}
      className={cn("flex flex-col gap-step-5", className)}
      onKeyDown={(event) => {
        const row = (event.target as Element).closest?.("a[data-row-link]");
        if (!row) return;
        const all = links();
        const at = all.indexOf(row as HTMLAnchorElement);
        const to =
          event.key === "ArrowDown"
            ? all[at + 1]
            : event.key === "ArrowUp"
              ? all[at - 1]
              : event.key === "Home"
                ? all[0]
                : event.key === "End"
                  ? all.at(-1)
                  : undefined;
        if (to) {
          event.preventDefault();
          to.focus();
          return;
        }
        // Up from the first row goes back to the list's search field.
        if (event.key === "ArrowUp" && at === 0) {
          const search = document.querySelector<HTMLElement>("[data-page-bar] input[type=search]:not([hidden])");
          if (search?.offsetParent) {
            event.preventDefault();
            search.focus();
          }
          return;
        }
        const item = itemOf(row);
        if (item?.removable && onRemove && modKey(event) && (event.key === "Backspace" || event.key === "Delete")) {
          event.preventDefault();
          (all[at + 1] ?? all[at - 1])?.focus();
          onRemove(item);
        }
      }}
      onTouchStart={(event) => {
        const row = (event.target as Element).closest?.("[data-row]");
        const item = itemOf(row ?? null);
        const anchor = row?.querySelector<HTMLElement>("[data-row-menu]");
        held.current = false;
        clearTimeout(hold.current);
        if (!item || !anchor || event.touches.length > 1) return;
        hold.current = setTimeout(() => {
          held.current = true;
          openMenu(item, anchor);
        }, 450);
      }}
      onTouchMove={() => clearTimeout(hold.current)}
      onTouchEnd={() => clearTimeout(hold.current)}
      onTouchCancel={() => clearTimeout(hold.current)}
      onClickCapture={(event) => {
        if (!held.current) return;
        held.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onContextMenu={(event) => {
        const row = (event.target as Element).closest?.("[data-row]");
        const item = itemOf(row ?? null);
        const anchor = row?.querySelector<HTMLElement>("[data-row-menu]");
        if (!item || !anchor) return;
        event.preventDefault();
        openMenu(item, anchor);
      }}
    >
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={section.label ? `rows-${section.id}` : undefined}>
          {section.label && (
            <h2
              id={`rows-${section.id}`}
              className="sticky top-bar z-10 -mx-step-2 flex h-heading items-center gap-step-2 bg-background px-step-2 text-caption font-medium text-muted-foreground"
            >
              {section.label}
              <span className="font-normal tabular-nums">{section.items.length}</span>
            </h2>
          )}
          <ul aria-label={section.label ? undefined : label} aria-labelledby={section.label ? `rows-${section.id}` : undefined}>
            {section.items.map((item) => {
              const more = (item.tags?.length ?? 0) - 2;
              const menuOpen = open && menu?.item.id === item.id;
              return (
                <li
                  key={item.id}
                  data-row={item.id}
                  data-held={menuOpen || opening === item.id || undefined}
                  aria-busy={opening === item.id || undefined}
                  className="group/row relative -mx-step-2 flex h-touch items-center gap-step-3 rounded-md px-step-2 [content-visibility:auto] pointer-coarse:[-webkit-touch-callout:none] pointer-coarse:select-none pointer-fine:hover:bg-accent has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-inset data-held:bg-accent md:h-row"
                >
                  <Mark of={item.mark} />
                  <span className="sr-only">{item.kind}:</span>
                  {/* Stretched over the row, so a click anywhere on it, or Enter, opens it. */}
                  <Link
                    data-row-link=""
                    href={item.href}
                    title={item.title || undefined}
                    onClick={(event) => follow(event, item.id)}
                    className="min-w-0 flex-1 truncate text-ui font-medium outline-none after:absolute after:inset-0"
                  >
                    {item.title || <span className="font-normal text-muted-foreground">{item.untitled ?? "Untitled"}</span>}
                  </Link>
                  {columns.meta && (
                    <span className={cn("hidden shrink-0 truncate text-caption text-muted-foreground md:block", metaWidth)}>
                      {item.meta}
                    </span>
                  )}
                  {columns.tags && (
                    <span className={cn("hidden shrink-0 items-center gap-step-1 overflow-hidden lg:flex", tagsWidth)}>
                      {item.tags?.slice(0, 2).map((tag) => (
                        <span
                          key={tag.id}
                          className="max-w-28 truncate rounded-sm bg-muted px-1.5 text-caption text-muted-foreground pointer-fine:group-hover/row:bg-background group-has-[a:focus-visible]/row:bg-background group-data-held/row:bg-background"
                        >
                          {tag.name}
                        </span>
                      ))}
                      {more > 0 && (
                        <span
                          title={item.tags!.slice(2).map((tag) => tag.name).join(", ")}
                          className="relative z-10 shrink-0 text-caption text-muted-foreground tabular-nums"
                        >
                          +{more}
                          <span className="sr-only"> more tags</span>
                        </span>
                      )}
                    </span>
                  )}
                  <time
                    dateTime={item.at}
                    title={item.at ? whenInFull(item.at) : undefined}
                    suppressHydrationWarning
                    className={cn(
                      "shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums pointer-fine:group-focus-within/row:invisible pointer-fine:group-hover/row:invisible pointer-fine:group-data-held/row:invisible",
                      whenWidth,
                    )}
                  >
                    {item.at ? when(item.at, now) : ""}
                  </time>
                  {/* Over the date, under a pointer or the cursor. Under a thumb the row is held instead. */}
                  <span className="absolute inset-y-0 end-step-1 z-10 hidden items-center gap-step-1 pointer-fine:group-focus-within/row:flex pointer-fine:group-hover/row:flex pointer-fine:group-data-held/row:flex">
                    {item.removable && onRemove && (
                      <Button
                        type="button"
                        variant="row"
                        size="icon-sm"
                        aria-label={`Delete ${item.title || "this"}`}
                        title="Delete"
                        onClick={() => onRemove(item)}
                      >
                        <Trash2Icon aria-hidden="true" strokeWidth={1.5} />
                      </Button>
                    )}
                    <Button
                      type="button"
                      data-row-menu=""
                      variant="row"
                      size="icon-sm"
                      aria-label={`More for ${item.title || "this"}`}
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      title="More"
                      onClick={(event) => openMenu(item, event.currentTarget)}
                    >
                      <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {/* One menu for the whole list, opened against the row that asked. */}
      <DropdownMenu open={open} onOpenChange={setOpen}>
        {menu && (
          <DropdownMenuContent
            anchor={menu.anchor}
            align="end"
            aria-label={`More for ${menu.item.title || "this"}`}
            finalFocus={() =>
              menu.anchor.isConnected && menu.anchor.offsetParent
                ? menu.anchor
                : (menu.anchor.closest("[data-row]")?.querySelector<HTMLElement>("a[data-row-link]") ?? false)
            }
          >
            <DropdownMenuGroup>
              <DropdownMenuLinkItem
                render={<Link href={menu.item.href} onClick={(event) => follow(event, menu.item.id)} />}
              >
                <CornerDownLeftIcon aria-hidden="true" />
                Open
                <DropdownMenuShortcut>
                  <Keys keys="↵" />
                </DropdownMenuShortcut>
              </DropdownMenuLinkItem>
              <DropdownMenuLinkItem render={<a href={menu.item.href} target="_blank" rel="noreferrer" />}>
                <ExternalLinkIcon aria-hidden="true" />
                Open in a new tab
              </DropdownMenuLinkItem>
              <DropdownMenuItem onClick={() => void copy(menu.item)}>
                <CopyIcon aria-hidden="true" />
                Copy link
              </DropdownMenuItem>
            </DropdownMenuGroup>
            {menu.item.removable && onRemove && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => onRemove(menu.item)}>
                  <Trash2Icon aria-hidden="true" />
                  Delete
                  <DropdownMenuShortcut>
                    <Keys keys="Mod-⌫" joined />
                  </DropdownMenuShortcut>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        )}
      </DropdownMenu>
    </div>
  );
}

/** A list's place while it loads: rows of the height and shape they will have, held still. */
export function RowsSkeleton({ rows = 14, heading = false }: { rows?: number; heading?: boolean }) {
  const widths = ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-2/5", "w-1/4", "w-1/2"];
  return (
    <div aria-hidden="true">
      {heading && (
        <div className="flex h-heading items-center">
          <div className="h-3 w-20 rounded-md bg-muted" />
        </div>
      )}
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex h-touch items-center gap-step-3 md:h-row">
          <div className="flex size-mark shrink-0 items-center justify-center">
            <div className="size-2 rounded-full bg-muted" />
          </div>
          <div className="min-w-0 flex-1">
            <div className={cn("h-3.5 rounded-md bg-muted", widths[row % widths.length])} />
          </div>
          <div className={cn("flex shrink-0 justify-end", whenWidth)}>
            <div className="h-3 w-8 rounded-md bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
