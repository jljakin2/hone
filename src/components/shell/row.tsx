"use client";

import { EllipsisIcon, TagIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { focusUndo } from "@/components/shell/bar-status";
import { linkActions, type MenuAction, type MenuGroups, MenuItems, useHold, useMenu } from "@/components/shell/menu";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu";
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
  /** What it is, in a word, for a screen reader and for what is said when it is deleted. */
  kind: string;
  /** One quiet fact straight after the title: where it came from, how far along it is. Left out on a phone. */
  meta?: React.ReactNode;
  /** Something the writer has to know, such as a save that has not gone through. Shown on a phone too. */
  note?: React.ReactNode;
  tags?: RowTag[];
  /** The date the list is in the order of. Given only where it is in the order of one. */
  at?: string;
  /** In a list with no dates, the quiet fact at a row's right end, such as how many things carry a tag. */
  end?: React.ReactNode;
  /** Stands in for the row's words and its actions while it is being changed where it is, such as a field to rename it in. */
  replace?: React.ReactNode;
  /** Whether Delete is offered. */
  removable?: boolean;
};

export type RowSection = { id: string; label?: string; items: RowItem[] };

/** Something a row's menu does besides opening and deleting it. */
export type RowAction = MenuAction & {
  /** Choosing takes the row from the list, so the cursor goes to the next one. */
  takes?: boolean;
};

function modKey(event: React.KeyboardEvent) {
  return (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
}

// About as many letters of tags as the room after the title holds at the caption size.
const tagLetters = 30;

// At a row's end, what is there goes from under the actions that come up over it. Beside the title it stays.
const givesWay = "pointer-fine:group-focus-within/row:invisible pointer-fine:group-hover/row:invisible pointer-fine:group-data-held/row:invisible";
const phoneGivesWay = "max-md:pointer-fine:group-focus-within/row:invisible max-md:pointer-fine:group-hover/row:invisible max-md:pointer-fine:group-data-held/row:invisible";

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
 * at the row's end opens the same one.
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
  pane = false,
  className,
}: {
  /** The list's name, for a screen reader. */
  label: string;
  sections: RowSection[];
  /** The moment the dates are told from, the same on the server and in the browser. */
  now: number;
  /** Opens a row in place of following its link. */
  onOpen?: (id: string) => void;
  /** Deletes a row marked removable. */
  onRemove?: (item: RowItem) => void;
  /**
   * What removing a row is called and drawn as, where it is not a delete: taking a primitive out of an essay.
   * `plain` when nothing is lost by it, so it does not take the colour of a delete.
   */
  removal?: { label: string; icon: React.ReactNode; plain?: boolean };
  /** What else a row's menu does. */
  actions?: (item: RowItem) => RowAction[];
  /** The row being opened, held pressed until its page comes. */
  opening?: string | null;
  /**
   * The row shown beside the list, where the page shows one (null while it shows none).
   * With `onOpen` a click then shows a row there and Enter opens it, and the page moves up and down itself.
   */
  current?: string | null;
  /** In a pane on a computer: a row keeps its title and its count or date there, and drops the rest. */
  narrow?: boolean;
  /** In a pane that scrolls by itself on a computer, so its headings stop at the pane's top and not under the bar. */
  pane?: boolean;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  // The row whose menu it is, what the menu holds, and the "…" it opened under. Opened at the pointer it has none.
  const [asked, setAsked] = useState<{ item: RowItem; label: string; groups: MenuGroups; button: HTMLElement | null } | null>(null);
  const router = useRouter();
  const menu = useMenu();
  const { opened, ...hold } = useHold();
  // The row under the pointer or the thumb, until its menu opens.
  const pressed = useRef<{ item: RowItem; tag?: RowTag } | null>(null);
  // Where the cursor goes when the menu closes, if not back to the row it was opened on.
  const after = useRef<HTMLElement | null>(null);

  const links = () => [...(list.current?.querySelectorAll<HTMLAnchorElement>("a[data-row-link]") ?? [])];
  const linkOf = (id: string) => list.current?.querySelector<HTMLAnchorElement>(`[data-row="${id}"] a[data-row-link]`) ?? null;
  const itemOf = (element: Element | null) => {
    const id = element?.closest("[data-row]")?.getAttribute("data-row");
    return sections.flatMap((section) => section.items).find((item) => item.id === id);
  };

  function openMenu(item: RowItem, button: HTMLElement | null) {
    after.current = null;
    setAsked({ item, label: item.title, groups: groupsFor(item), button });
    menu.setOpen(true);
  }

  /** The menu at the pointer: the tag's where it is on one, and the row's anywhere else. */
  function openAtPointer({ item, tag }: { item: RowItem; tag?: RowTag }) {
    if (!tag) return openMenu(item, null);
    const href = `/tags/${tag.id}`;
    after.current = null;
    setAsked({
      item,
      label: tag.name,
      groups: [[{ id: "open", label: "Open tag", icon: <TagIcon aria-hidden="true" />, onSelect: () => router.push(href) }], linkActions(href)],
      button: null,
    });
    menu.setOpen(true);
  }

  /** What is at a point of the list. A row's link lies over its tags, so a tag is found by its place. */
  function at(target: Element, { clientX, clientY }: { clientX: number; clientY: number }) {
    const item = itemOf(target);
    if (!item) return null;
    const chip = [...(target.closest("[data-row]")?.querySelectorAll<HTMLElement>("[data-tag]") ?? [])].find((one) => {
      const box = one.getBoundingClientRect();
      return clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom;
    });
    return { item, tag: item.tags?.find((tag) => tag.id === chip?.dataset.tag) };
  }

  function follow(event: React.MouseEvent, id: string) {
    // A new tab or window follows the link as it is.
    if (current !== undefined && onOpen && event.detail === 0) return;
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

  /** The row after this one, for the cursor when an action takes the row from the list. */
  function leave(item: RowItem) {
    const all = links();
    const at = all.indexOf(linkOf(item.id)!);
    after.current = all[at + 1] ?? all[at - 1] ?? null;
  }

  /** All a row's menu holds, for the pointer's and the button's alike. */
  function groupsFor(item: RowItem): MenuGroups {
    const own = (actions?.(item) ?? []).map(({ takes, ...action }): MenuAction => {
      if (!takes) return action;
      return {
        ...action,
        onSelect: action.onSelect && (() => {
          leave(item);
          action.onSelect?.();
          after.current?.focus();
        }),
        onChoose: action.onChoose && ((value) => {
          leave(item);
          action.onChoose?.(value);
        }),
      };
    });
    return [
      own,
      linkActions(item.href),
      item.removable && onRemove
        ? [
            {
              id: "remove",
              label: removal?.label ?? "Delete",
              icon: removal?.icon ?? <Trash2Icon aria-hidden="true" />,
              keys: "Mod-⌫",
              removes: !removal?.plain,
              onSelect: () => remove(item),
            },
          ]
        : [],
    ];
  }

  const items = asked && <MenuItems groups={asked.groups} menu={menu} />;
  const menuLabel = `More for ${asked?.label || "this"}`;
  // Back to the row: its words, which every size shows, not a button that only hover does.
  const finalFocus = () => after.current ?? (asked && linkOf(asked.item.id)) ?? false;
  const gone = (open: boolean) => {
    if (!open) menu.settle();
  };

  // A list with no dates keeps no column for them.
  const dated = sections.some((section) =>
    section.items.some((item) => item.at),
  );

  return (
    <>
      <ContextMenu
        open={menu.open && asked?.button === null}
        onOpenChange={(open) => {
          if (!open) return menu.setOpen(false);
          if (!pressed.current) return;
          opened();
          openAtPointer(pressed.current);
        }}
        onOpenChangeComplete={gone}
      >
        <ContextMenuTrigger
          ref={list}
          className={cn("flex flex-col gap-step-6", className)}
          onKeyDown={(event) => {
            const row = (event.target as Element).closest?.("a[data-row-link]");
            if (!row) return;
            // After a delete, Tab goes to its Undo.
            if (event.key === "Tab" && !event.shiftKey && focusUndo()) return event.preventDefault();
            const all = links();
            const at = all.indexOf(row as HTMLAnchorElement);
            const to =
              current !== undefined && onOpen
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
            if (event.key === "ArrowUp" && at === 0 && !(current !== undefined && onOpen)) {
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
          {...hold}
          onTouchStart={(event) => {
            hold.onTouchStart();
            const target = event.target as Element;
            pressed.current = target.closest("button, input") ? null : at(target, event.touches[0]);
            if (!pressed.current) event.preventBaseUIHandler();
          }}
          onContextMenu={(event) => {
            const target = event.target as Element;
            pressed.current = target.closest("input") ? null : at(target, event);
            if (pressed.current) return;
            // Between the rows, and in a name being typed, the browser's own menu.
            event.preventBaseUIHandler();
            event.nativeEvent.stopImmediatePropagation();
          }}
        >
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={section.label ? `rows-${section.id}` : undefined}>
              {section.label && (
                <h2
                  id={`rows-${section.id}`}
                  className={cn(
                    "sticky top-under-bar z-10 -ms-step-2 mb-step-1 flex h-row items-center gap-step-2 border-b bg-background px-step-2 text-ui font-medium pointer-fine:-me-step-2",
                    pane && "lg:top-0",
                  )}
                >
                  <span className="truncate">{section.label}</span>
                  <span className="text-caption font-normal text-muted-foreground tabular-nums">{section.items.length.toLocaleString("en-GB")}</span>
                </h2>
              )}
              <ul
                aria-label={section.label && section.label !== label ? `${label}: ${section.label}` : label}
              >
                {section.items.map((item) => {
                  const tags = fitTags(item.tags ?? []);
                  const menuOpen = menu.open && asked?.item.id === item.id;
                  if (item.replace !== undefined) {
                    // The row's own box, drawn as the row the keys are on, with its fact still at its end. What went wrong may hang below it, so nothing is clipped.
                    return (
                      <li
                        key={item.id}
                        data-row={item.id}
                        className="relative -ms-step-2 flex h-touch items-center gap-step-3 rounded-md bg-accent px-step-2 ring-2 ring-ring/60 ring-inset md:h-row pointer-fine:-me-step-2"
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
                        "group/row relative -ms-step-2 flex h-touch items-center gap-step-3 rounded-md ps-step-2 [content-visibility:auto]",
                        "pointer-coarse:select-none pointer-fine:-me-step-2 pointer-fine:pe-step-2 pointer-fine:hover:bg-accent has-[a:focus-visible]:bg-accent has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60 has-[a:focus-visible]:ring-inset data-current:bg-accent data-held:bg-accent md:h-row",
                        // A narrow column gives a title a second line, not a cut.
                        narrow && "lg:max-[100rem]:h-auto lg:max-[100rem]:min-h-row lg:max-[100rem]:py-step-2",
                      )}
                    >
                      <span className="sr-only">{item.kind}:</span>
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
                      {/* On a computer it comes last, with room for the actions, so the rest stays by the title. */}
                      <span className={cn("min-w-0 flex-1", !narrow && "md:order-2 md:min-w-18")} />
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
                        <span className={cn("shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums", narrow ? givesWay : phoneGivesWay)}>
                          {item.end}
                        </span>
                      )}
                      {dated && (
                        <time
                          dateTime={item.at}
                          title={item.at ? whenInFull(item.at) : undefined}
                          suppressHydrationWarning
                          className={cn(
                            "shrink-0 text-end text-caption whitespace-nowrap text-muted-foreground tabular-nums",
                            narrow ? givesWay : phoneGivesWay,
                            // As wide as the two actions that come up over it, and no wider than it has to be.
                            narrow && "lg:w-auto lg:min-w-14",
                          )}
                        >
                          {item.at ? when(item.at, now) : ""}
                        </time>
                      )}
                      {/* At the row's end, under a pointer or the cursor. */}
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
                          className="relative z-10 -ms-step-3 hidden md:order-3 pointer-coarse:inline-flex"
                          onClick={() => remove(item)}
                        >
                          {removal.icon}
                        </Button>
                      )}
                      {/* Under a thumb there is no hover: the way to a row's actions is always there, quiet, a thumb wide. */}
                      <Button
                        type="button"
                        variant="quiet"
                        size="icon-tap"
                        aria-label={`More for ${item.title || "this"}`}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        className="relative z-10 -ms-step-3 hidden md:order-3 pointer-coarse:inline-flex"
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
        </ContextMenuTrigger>
        <ContextMenuContent aria-label={menuLabel} finalFocus={finalFocus}>
          {items}
        </ContextMenuContent>
      </ContextMenu>
      {/* The same menu, under the "…" that was pressed. Beside the other and not in it: see context-menu.tsx. */}
      <DropdownMenu open={menu.open && Boolean(asked?.button)} onOpenChange={menu.setOpen} onOpenChangeComplete={gone}>
        <DropdownMenuContent anchor={asked?.button} align="end" aria-label={menuLabel} finalFocus={finalFocus}>
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** A list's place while it loads: rows of the height and shape they will have, held still. `heading` is for a list in groups. */
export function RowsSkeleton({ rows = 14, heading = false }: { rows?: number; heading?: boolean }) {
  const widths = ["w-2/5", "w-1/2", "w-1/3", "w-3/5", "w-2/5", "w-1/4", "w-1/2"];
  return (
    <div aria-hidden="true">
      {heading && (
        <div className="-ms-step-2 mb-step-1 flex h-row items-center border-b px-step-2 pointer-fine:-me-step-2">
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
