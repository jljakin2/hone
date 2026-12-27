"use client";

import { CopyIcon, EllipsisIcon, ExternalLinkIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Keys } from "@/components/command-menu/keys";
import { focusUndo, showStatus } from "@/components/shell/bar-status";
import { Mark, type MarkOf } from "@/components/shell/mark";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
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
  /** What it is, or how far along, drawn in the margin before its words. Left out where every row is the same thing. */
  mark?: MarkOf;
  /** What it is, in a word, for a screen reader and for what is said when it is deleted. */
  kind: string;
  /** One quiet fact straight after the title: where it came from, how far along it is. Left out on a phone. */
  meta?: React.ReactNode;
  /** Something the writer has to know, such as a save that has not gone through. Shown on a phone too. */
  note?: React.ReactNode;
  tags?: RowTag[];
  /** When it was last changed. */
  at?: string;
  /** In a list with no dates, the quiet fact at a row's right end, such as how many things carry a tag. */
  end?: React.ReactNode;
  /** Stands in for the row's words and its actions while it is being changed where it is, such as a field to rename it in. */
  replace?: React.ReactNode;
  /** Whether Delete is offered. */
  removable?: boolean;
};

export type RowSection = { id: string; label?: string; items: RowItem[] };

/** Something a row's menu does besides opening and deleting it. With `choices` it is a choice of one, in a sub-menu. */
export type RowAction = {
  id: string;
  label: string;
  icon: React.ReactNode;
  /** The key that does it from the row, shown beside it. The list that passes it binds it. */
  keys?: string;
  choices?: { value: string; label: string; mark?: MarkOf }[];
  /** The choice the row is on now, ticked. */
  value?: string;
  /** Said in place of the choices when there are none. */
  none?: string;
  onChoose?: (value: string) => void;
  onSelect?: () => void;
  /** Choosing takes the row from the list, so the cursor goes to the next one. */
  takes?: boolean;
};

function modKey(event: React.KeyboardEvent) {
  return (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
}

// About as many letters of tags as the room before the date holds at the caption size.
const tagLetters = 30;

/** The tags a row has room for, whole: the first, the second too if both fit, and how many are left for "+n". */
export function fitTags(tags: RowTag[]): { shown: RowTag[]; more: number } {
  if (!tags.length) return { shown: [], more: 0 };
  const two = tags.length > 1 && tags[0].name.length + tags[1].name.length <= tagLetters;
  const shown = tags.slice(0, two ? 2 : 1);
  return { shown, more: tags.length - shown.length };
}

const menuButton = (row: Element | null | undefined) =>
  [...(row?.querySelectorAll<HTMLElement>("[data-row-menu]") ?? [])].find((button) => button.offsetParent) ?? null;

/**
 * The one list (decision 0045). Each row is a single line, 36px on a computer
 * and 44px under a thumb. Its words start on the x of the page's title, with
 * the mark of what it is hanging in the margin before them; one quiet fact
 * follows the title directly; its tags, only as many as fit whole, sit against
 * the date at the right. The whole row opens it. Up and down move between
 * rows and Enter opens one. A row's actions come up over its date under the
 * pointer or the cursor, and all of them are in its menu, which a right click
 * opens too; on a phone the menu is behind the "…" at the row's end, or a
 * thumb held on the row.
 */
export function Rows({
  label,
  sections,
  now,
  onOpen,
  onRemove,
  removal,
  actions,
  opening,
  current,
  narrow = false,
  margin = true,
  columns = 1,
  className,
}: {
  /** How many columns each section runs in, read down one and then the next: for rows that are a name and a number. */
  columns?: number;
  /** False for a list inside a document, whose margin on a phone has no room for the marks: there they are left out. */
  margin?: boolean;
  /** The list's name, for a screen reader. */
  label: string;
  sections: RowSection[];
  /** The moment the dates are told from, the same on the server and in the browser. */
  now: number;
  /** Opens a row in place of following its link. */
  onOpen?: (id: string) => void;
  /** Deletes a row marked removable. */
  onRemove?: (item: RowItem) => void;
  /** What removing a row is called and drawn as, where it is not a delete: taking a primitive out of an essay. */
  /** `plain` when nothing is lost by it, so it does not take the colour of a delete. */
  removal?: { label: string; icon: React.ReactNode; plain?: boolean };
  /** What else a row's menu does. */
  actions?: (item: RowItem) => RowAction[];
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  /**
   * The row shown beside the list, where the page shows one (null while it shows none).
   * A click then shows a row there and Enter opens it, and the page moves up and down itself.
   */
  current?: string | null;
  /** In a pane on a computer: a row keeps its title and its date there, and drops the rest. */
  narrow?: boolean;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ item: RowItem; anchor: HTMLElement } | null>(null);
  const [open, setOpen] = useState(false);
  // A thumb held on a row opens its menu, as a right click does; the lift that follows opens and closes nothing.
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  // Where the cursor goes when the menu closes, if not back to the row it was opened on.
  const after = useRef<HTMLElement | null>(null);
  // What a menu item asked for, done when the menu has closed.
  const then = useRef<(() => void) | null>(null);
  // Such an item was picked: where the cursor goes next is its own business.
  const acted = useRef(false);

  const links = () => [...(list.current?.querySelectorAll<HTMLAnchorElement>("a[data-row-link]") ?? [])];
  const linkOf = (id: string) => list.current?.querySelector<HTMLAnchorElement>(`[data-row="${id}"] a[data-row-link]`) ?? null;
  const itemOf = (element: Element | null) => {
    const id = element?.closest("[data-row]")?.getAttribute("data-row");
    return sections.flatMap((section) => section.items).find((item) => item.id === id);
  };

  function openMenu(item: RowItem, anchor: HTMLElement) {
    after.current = null;
    then.current = null;
    acted.current = false;
    setMenu({ item, anchor });
    setOpen(true);
  }

  function follow(event: React.MouseEvent, id: string) {
    // A new tab or window follows the link as it is.
    if (current !== undefined && event.detail === 0) return;
    if (!onOpen || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(id);
  }

  /** Deletes a row and puts the cursor on the one after it, so the keys go on down the list. */
  function remove(item: RowItem) {
    const all = links();
    const at = all.indexOf(linkOf(item.id)!);
    const next = all[at + 1] ?? all[at - 1] ?? null;
    after.current = next;
    onRemove?.(item);
    next?.focus();
  }

  // A sheet on a phone closes without saying when it has gone: what a menu item asked for runs then all the same.
  useEffect(() => {
    if (open || !then.current) return;
    const wait = setTimeout(() => {
      const next = then.current;
      then.current = null;
      next?.();
    }, 250);
    return () => clearTimeout(wait);
  }, [open]);

  /** The row after this one, for the cursor when an action takes the row from the list. */
  function leave(item: RowItem) {
    const all = links();
    const at = all.indexOf(linkOf(item.id)!);
    after.current = all[at + 1] ?? all[at - 1] ?? null;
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

  const own = menu ? (actions?.(menu.item) ?? []) : [];
  // A list with no dates keeps no column for them.
  const dated = sections.some((section) =>
    section.items.some((item) => item.at),
  );

  return (
    <div
      ref={list}
      className={cn("flex flex-col gap-step-4", className)}
      onKeyDown={(event) => {
        const row = (event.target as Element).closest?.("a[data-row-link]");
        if (!row) return;
        // After a delete, Tab goes to its Undo.
        if (event.key === "Tab" && !event.shiftKey && focusUndo()) return event.preventDefault();
        const all = links();
        const at = all.indexOf(row as HTMLAnchorElement);
        const to =
          current !== undefined
            ? undefined
            : event.key === "ArrowDown"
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
        if (event.key === "ArrowUp" && at === 0 && current === undefined) {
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
          remove(item);
        }
      }}
      onTouchStart={(event) => {
        const row = (event.target as Element).closest?.("[data-row]");
        const item = itemOf(row ?? null);
        const anchor = menuButton(row);
        held.current = false;
        clearTimeout(hold.current);
        if (!item || !anchor || event.touches.length > 1 || (event.target as Element).closest("button")) return;
        hold.current = setTimeout(() => {
          held.current = true;
          openMenu(item, anchor);
        }, 450);
      }}
      onTouchMove={() => clearTimeout(hold.current)}
      onTouchEnd={(event) => {
        clearTimeout(hold.current);
        // The lift ends the hold and nothing more: without this the browser follows it with a
        // mouse press and a click where the finger was, which is now the sheet's backdrop.
        if (held.current && event.cancelable) event.preventDefault();
      }}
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
        const anchor = menuButton(row);
        if (!item || !anchor) return;
        event.preventDefault();
        if (!held.current) openMenu(item, anchor);
      }}
    >
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={section.label ? `rows-${section.id}` : undefined}>
          {section.label && (
            <h2
              id={`rows-${section.id}`}
              className="sticky top-under-bar z-10 -ms-8 -me-step-2 flex h-heading items-center gap-step-2 bg-background ps-8 pe-step-2 text-caption font-medium text-muted-foreground"
            >
              {section.label}
              <span className="font-normal tabular-nums">{section.items.length}</span>
            </h2>
          )}
          <ul
            aria-label={section.label ? undefined : label}
            aria-labelledby={section.label ? `rows-${section.id}` : undefined}
            className={cn(columns > 1 && "gap-x-step-5")}
            style={columns > 1 ? { columnCount: columns } : undefined}
          >
            {section.items.map((item) => {
              const tags = fitTags(item.tags ?? []);
              const menuOpen = open && menu?.item.id === item.id;
              // In columns nothing hangs in a margin: the next column is there.
              const inColumn = columns > 1 && "-ms-step-2 break-inside-avoid ps-step-2";
              if (item.replace !== undefined) {
                // The row's own box, drawn as the row the keys are on, with its fact still at its end. What went wrong may hang below it, so nothing is clipped.
                return (
                  <li
                    key={item.id}
                    data-row={item.id}
                    className={cn(
                      "relative -ms-8 flex h-touch items-center gap-step-3 rounded-md bg-accent ps-8 pe-step-2 ring-2 ring-ring/60 ring-inset md:h-row pointer-fine:-me-step-2",
                      !margin && "max-md:ms-0 max-md:ps-0",
                      inColumn,
                    )}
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
                  data-held={menuOpen || opening === item.id || undefined}
                  data-current={current === item.id || undefined}
                  aria-busy={opening === item.id || undefined}
                  className={cn(
                    "group/row relative -ms-8 flex h-touch items-center gap-step-3 rounded-md ps-8 [content-visibility:auto]",
                    !margin && "max-md:ms-0 max-md:ps-0",
                    inColumn,
                    " pointer-coarse:[-webkit-touch-callout:none] pointer-coarse:select-none pointer-fine:-me-step-2 pointer-fine:pe-step-2 pointer-fine:hover:bg-accent has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-inset data-current:bg-accent data-held:bg-accent md:h-row",
                    // A narrow column gives a title a second line, not a cut.
                    narrow && "lg:max-[100rem]:h-auto lg:max-[100rem]:min-h-row lg:max-[100rem]:py-step-2",
                  )}
                >
                  {item.mark && <Mark of={item.mark} className={cn("absolute start-step-2", !margin && "max-md:hidden")} />}
                  <span className="sr-only">{item.kind}:</span>
                  {/* Stretched over the row, so a click anywhere on it, or Enter, opens it. */}
                  <Link
                    data-row-link=""
                    href={item.href}
                    aria-current={current === item.id || undefined}
                    title={item.title || undefined}
                    onClick={(event) => follow(event, item.id)}
                    className={cn(
                      "min-w-0 truncate text-ui font-medium outline-none after:absolute after:inset-0",
                      narrow && "lg:max-[100rem]:line-clamp-2 lg:max-[100rem]:whitespace-normal",
                    )}
                  >
                    {item.title || <span className="font-normal text-muted-foreground">{item.untitled ?? "Untitled"}</span>}
                  </Link>
                  {item.note && <span className="min-w-0 shrink-0 text-caption text-muted-foreground empty:hidden">{item.note}</span>}
                  {item.meta && (
                    <span className={cn("min-w-0 shrink-[1000] truncate text-caption text-muted-foreground max-md:hidden", narrow && "lg:hidden")}>
                      {item.meta}
                    </span>
                  )}
                  <span className="min-w-0 flex-1" />
                  {tags.shown.length > 0 && !narrow && (
                    <span className="hidden max-w-72 shrink-0 items-center justify-end gap-step-3 overflow-hidden lg:flex">
                      {tags.shown.map((tag) => (
                        <span key={tag.id} className="truncate text-caption text-muted-foreground/75">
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
                    <span className="shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums pointer-fine:group-focus-within/row:invisible pointer-fine:group-hover/row:invisible pointer-fine:group-data-held/row:invisible">
                      {item.end}
                    </span>
                  )}
                  {dated && (
                    <time
                      dateTime={item.at}
                      title={item.at ? whenInFull(item.at) : undefined}
                      suppressHydrationWarning
                      className={cn(
                        "shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums pointer-fine:group-focus-within/row:invisible pointer-fine:group-hover/row:invisible pointer-fine:group-data-held/row:invisible md:w-20",
                        // As wide as the two actions that come up over it, and no wider than it has to be.
                        narrow && "lg:w-auto lg:min-w-14",
                      )}
                    >
                      {item.at ? when(item.at, now) : ""}
                    </time>
                  )}
                  {/* Over the date, under a pointer or the cursor. */}
                  <span className="absolute inset-y-0 end-step-1 z-10 hidden items-center gap-step-1 pointer-fine:group-focus-within/row:flex pointer-fine:group-hover/row:flex pointer-fine:group-data-held/row:flex">
                    {item.removable && onRemove && (
                      <Button
                        type="button"
                        variant="row"
                        size="icon-sm"
                        aria-label={`${removal?.label ?? "Delete"} ${item.title || "this"}`}
                        title={removal?.label ?? "Delete"}
                        onClick={() => remove(item)}
                      >
                        {removal?.icon ?? (
                          <Trash2Icon aria-hidden="true" strokeWidth={1.5} />
                        )}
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
                  {/* Where this is what the list is for, a thumb does not have to look for it in the menu. */}
                  {item.removable && onRemove && removal?.plain && (
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon-tap"
                      aria-label={`${removal.label} ${item.title || "this"}`}
                      className="relative z-10 -ms-step-3 hidden pointer-coarse:inline-flex"
                      onClick={() => remove(item)}
                    >
                      {removal.icon}
                    </Button>
                  )}
                  {/* Under a thumb there is no hover: the way to a row's actions is always there, quiet, a thumb wide. */}
                  <Button
                    type="button"
                    data-row-menu=""
                    variant="quiet"
                    size="icon-tap"
                    aria-label={`More for ${item.title || "this"}`}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    className="relative z-10 -ms-step-3 hidden pointer-coarse:inline-flex"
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

      {/* One menu for the whole list, opened against the row that asked. */}
      <DropdownMenu
        open={open}
        onOpenChange={setOpen}
        // However it closed, the cursor ends on a row: the next one after a delete, else the one it was opened on.
        onOpenChangeComplete={(now) => {
          if (now || !menu) return;
          // An action that opens something of its own runs once the menu has gone, so the two do not fight over the cursor.
          const next = then.current;
          then.current = null;
          if (next) return next();
          if (acted.current) return;
          const to = after.current ?? linkOf(menu.item.id);
          if (to?.isConnected) to.focus();
        }}
      >
        {menu && (
          <DropdownMenuContent
            anchor={menu.anchor}
            align="end"
            aria-label={`More for ${menu.item.title || "this"}`}
            // Back to the row: its words, which every size shows, not a button that only hover does.
            finalFocus={() => after.current ?? linkOf(menu.item.id) ?? false}
          >
            {own.length > 0 && (
              <>
                <DropdownMenuGroup>
                  {own.map((action) =>
                    action.choices ? (
                      <DropdownMenuSub key={action.id}>
                        <DropdownMenuSubTrigger>
                          {action.icon}
                          {action.label}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          <DropdownMenuGroup>
                            <DropdownMenuLabel>{action.label}</DropdownMenuLabel>
                            {!action.choices.length ? (
                              <DropdownMenuItem disabled>{action.none}</DropdownMenuItem>
                            ) : action.value !== undefined ? (
                              <DropdownMenuRadioGroup
                                value={action.value}
                                onValueChange={(value: string) => {
                                  setOpen(false);
                                  action.onChoose?.(value);
                                }}
                              >
                                {action.choices.map((choice) => (
                                  <DropdownMenuRadioItem key={choice.value} value={choice.value}>
                                    {choice.mark && <Mark of={choice.mark} />}
                                    {choice.label}
                                  </DropdownMenuRadioItem>
                                ))}
                              </DropdownMenuRadioGroup>
                            ) : (
                              action.choices.map((choice) => (
                                <DropdownMenuItem
                                  key={choice.value}
                                  onClick={() => {
                                    if (action.takes) leave(menu.item);
                                    setOpen(false);
                                    action.onChoose?.(choice.value);
                                  }}
                                >
                                  {choice.mark && <Mark of={choice.mark} />}
                                  <span className="truncate">{choice.label}</span>
                                </DropdownMenuItem>
                              ))
                            )}
                          </DropdownMenuGroup>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                    ) : (
                      <DropdownMenuItem
                        key={action.id}
                        onClick={() => {
                          if (action.takes) leave(menu.item);
                          then.current = action.onSelect ?? null;
                          acted.current = true;
                          setOpen(false);
                        }}
                      >
                        {action.icon}
                        {action.label}
                        {action.keys && (
                          <DropdownMenuShortcut>
                            <Keys keys={action.keys} joined />
                          </DropdownMenuShortcut>
                        )}
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuGroup>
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
                <DropdownMenuItem
                  variant={removal?.plain ? "default" : "destructive"}
                  onClick={() => remove(menu.item)}
                >
                  {removal?.icon ?? <Trash2Icon aria-hidden="true" />}
                  {removal?.label ?? "Delete"}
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
        <div key={row} className="relative flex h-touch items-center gap-step-3 md:h-row">
          <div className="absolute -start-step-5 flex size-mark items-center justify-center">
            <div className="size-2 rounded-full bg-muted" />
          </div>
          <div className="min-w-0 flex-1">
            <div className={cn("h-3.5 rounded-md bg-muted", widths[row % widths.length])} />
          </div>
          <div className="flex w-20 shrink-0 justify-end">
            <div className="h-3 w-8 rounded-md bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
