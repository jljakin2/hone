"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, use, useRef, useState } from "react";

import { type IconName, KindIcon } from "@/components/shell/icons";
import { focusUndo } from "@/components/shell/bar-status";
import { linkActions, type MenuAction, type MenuGroups, MenuItems, useHold, useMenu } from "@/components/shell/menu";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu";
import { useMoves } from "@/lib/motion";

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
  /** On a card: how its own words start. Null where it has none to show, and left out until they are read. */
  words?: string | null;
  /** The date the list is in the order of. Given only where it is in the order of one. */
  at?: string;
  /** In a list with no dates, the quiet fact at a row's right end, such as how many things carry a tag. */
  end?: React.ReactNode;
  /** Stands in for the row's words and its actions while it is being changed where it is, such as a field to rename it in. */
  replace?: React.ReactNode;
  /** Whether Delete is offered. */
  removable?: boolean;
  /** In a table: what each column but the title and the tags holds, by the column's id. A date is its ISO moment. */
  cells?: Record<string, string | number | null | undefined>;
};

export type RowSection = {
  id: string;
  label?: string;
  /** Beside the label: the kind or type the group is of. */
  icon?: IconName;
  items: RowItem[];
  /** In a plain list, shows only the first of its rows, with a way to all of them in its heading: once there are more, or `always` where that is a page to work in. */
  top?: { rows: number; href: string; always?: boolean };
};

/** Something a row's menu does besides opening and deleting it. */
export type RowAction = MenuAction & {
  /** Choosing takes the row from the list, so the cursor goes to the next one. */
  takes?: boolean;
};

/**
 * An item's row among some. In a list grouped by tag an item can stand under
 * several headings: then the one holding the cursor, or else one on the screen,
 * so the cursor never jumps to a copy far off.
 */
export function rowOf(root: ParentNode | null, id: string): HTMLAnchorElement | null {
  const rows = [...(root?.querySelectorAll<HTMLAnchorElement>(`[data-row="${id}"] a[data-row-link]`) ?? [])];
  const seen = (row: Element) => {
    const { top, bottom } = row.getBoundingClientRect();
    return bottom >= 0 && top <= window.innerHeight;
  };
  return rows.find((row) => row === document.activeElement) ?? rows.find(seen) ?? rows[0] ?? null;
}

export function modKey(event: React.KeyboardEvent) {
  return (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
}

/** What a row asks of the list it is in. */
type Area = {
  /** Opens a row's menu under the button pressed. */
  openMenu: (item: RowItem, button: HTMLElement) => void;
  /** A click on a row's link. */
  follow: (event: React.MouseEvent, id: string) => void;
  /** Deletes a row and puts the cursor on the next. */
  remove: (item: RowItem) => void;
  /** The row whose menu is open. */
  held: string | null;
};

const AreaContext = createContext<Area | null>(null);

export function useRowArea(): Area {
  const area = use(AreaContext);
  if (!area) throw new Error("A row sits in a RowArea.");
  return area;
}

export type RowAreaProps = {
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
  /**
   * The row shown beside the list, where the page shows one (null while it shows none).
   * With `onOpen` a click then shows a row there and Enter opens it, and the page moves up and down itself.
   */
  current?: string | null;
};

/**
 * What a list and a table of rows share (decisions 0045 and 0060): up and
 * down move between rows, Enter opens one, Mod-⌫ deletes it, and a right
 * click, or a held thumb, opens the row's menu at the pointer, or a tag's
 * where it lands on a tag. The "…" of a row opens the same one. A row is
 * marked `data-row` and its link `data-row-link`.
 */
export function RowArea({
  items: all,
  onOpen,
  onRemove,
  removal,
  actions,
  current,
  manyFor,
  onKeyDown,
  className,
  children,
}: RowAreaProps & {
  items: RowItem[];
  /** The menu of a row that is one of several selected: it acts on them all. */
  manyFor?: (item: RowItem) => MenuGroups | undefined;
  /** Keys the list takes before its rows do. */
  onKeyDown?: (event: React.KeyboardEvent) => void;
  className?: string;
  children: React.ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  useMoves(list);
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
  const linkOf = (id: string) => rowOf(list.current, id);
  const itemOf = (element: Element | null) => {
    const id = element?.closest("[data-row]")?.getAttribute("data-row");
    return all.find((item) => item.id === id);
  };

  function openMenu(item: RowItem, button: HTMLElement | null) {
    after.current = null;
    setAsked({ item, label: manyFor?.(item) ? "the selected" : item.title, groups: groupsFor(item), button });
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
      groups: [[{ id: "open", label: "Open tag", icon: <KindIcon name="tag" />, onSelect: () => router.push(href) }], linkActions(href)],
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

  /** The row after an item's, or before it, that is not the item's own under another heading. */
  function beyond(item: RowItem) {
    const rows = links();
    const at = rows.indexOf(linkOf(item.id)!);
    const other = (row: HTMLElement) => row.closest("[data-row]")?.getAttribute("data-row") !== item.id;
    return rows.slice(at + 1).find(other) ?? rows.slice(0, Math.max(at, 0)).findLast(other) ?? null;
  }

  /** Deletes a row and puts the cursor on the one after it, so the keys go on down the list. */
  function remove(item: RowItem) {
    const next = beyond(item);
    after.current = next;
    onRemove?.(item);
    next?.focus();
  }

  /** The row after this one, for the cursor when an action takes the row from the list. */
  function leave(item: RowItem) {
    after.current = beyond(item);
  }

  /** All a row's menu holds, for the pointer's and the button's alike. */
  function groupsFor(item: RowItem): MenuGroups {
    const many = manyFor?.(item);
    if (many) return many;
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

  return (
    <AreaContext value={{ openMenu, follow, remove, held: menu.open && asked ? asked.item.id : null }}>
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
          className={className}
          onKeyDown={(event) => {
            onKeyDown?.(event);
            if (event.defaultPrevented) return;
            const row = (event.target as Element).closest?.("a[data-row-link]");
            if (!row) return;
            // After a delete, Tab goes to its Undo.
            if (event.key === "Tab" && !event.shiftKey && focusUndo()) return event.preventDefault();
            const rows = links();
            const at = rows.indexOf(row as HTMLAnchorElement);
            const to =
              current !== undefined && onOpen
                ? undefined
                : event.key === "ArrowDown"
                ? rows[at + 1]
                : event.key === "ArrowUp"
                  ? rows[at - 1]
                  : event.key === "Home"
                    ? rows[0]
                    : event.key === "End"
                      ? rows.at(-1)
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
            pressed.current = target.closest("button, input, [role=checkbox]") ? null : at(target, event.touches[0]);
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
          {children}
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
    </AreaContext>
  );
}
