"use client";

import { CopyIcon, ExternalLinkIcon } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";

import { Keys } from "@/components/command-menu/keys";
import { showStatus } from "@/components/shell/bar-status";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Something a menu does. With `choices` it is a choice of one, in a sub-menu; with `href`, a link to a new tab. */
export type MenuAction = {
  id: string;
  label: string;
  icon: React.ReactNode;
  /** The key that does it too, shown beside it. The page that passes it binds it. */
  keys?: string;
  choices?: { value: string; label: string; icon?: React.ReactNode }[];
  /** The choice it is on now, ticked. */
  value?: string;
  /** Said in place of the choices when there are none. */
  none?: string;
  onChoose?: (value: string) => void;
  /** Done once the menu has closed, so what it opens keeps the cursor. */
  onSelect?: () => void;
  /** Opens this address in a new tab. */
  href?: string;
  /** It removes something: in the colour of that, and last. */
  removes?: boolean;
};

/** A menu's items, in the groups a line parts. An empty group is left out. */
export type MenuGroups = MenuAction[][];

/** Copies a page's address and says so in the bar. */
export async function copyLink(href: string) {
  try {
    await navigator.clipboard.writeText(new URL(href, location.origin).href);
    showStatus({ message: "Link copied" });
  } catch {
    showStatus({ message: "The link could not be copied.", tone: "error" });
  }
  setTimeout(() => showStatus(null), 2000);
}

/** What any thing with a page of its own offers: the page in a new tab, and its address. */
export const linkActions = (href: string): MenuAction[] => [
  { id: "new-tab", label: "Open in a new tab", icon: <ExternalLinkIcon aria-hidden="true" />, href },
  { id: "copy-link", label: "Copy link", icon: <CopyIcon aria-hidden="true" />, onSelect: () => void copyLink(href) },
];

/**
 * A menu's open state, with what was picked held until the menu has gone and
 * handed the cursor back, so a field or a dialog it opens keeps the cursor. A sheet on a
 * phone closes without saying when it has gone, so a short wait stands in.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const picked = useRef<(() => void) | null>(null);
  const settle = () => {
    const next = picked.current;
    picked.current = null;
    next?.();
  };
  useEffect(() => {
    if (open || !picked.current) return;
    const wait = setTimeout(settle, 250);
    return () => clearTimeout(wait);
  }, [open]);
  return {
    open,
    setOpen(next: boolean) {
      if (next) picked.current = null;
      setOpen(next);
    },
    /** Closes the menu, then does this. */
    pick(action: () => void) {
      picked.current = action;
      setOpen(false);
    },
    /** The menu has gone: what was picked in it is done now. */
    settle,
  };
}

type Menu = ReturnType<typeof useMenu>;

/** The items of a menu, the same whether it opened at the pointer or under a "…". */
export function MenuItems({ groups, menu }: { groups: MenuGroups; menu: Menu }) {
  return groups
    .filter((group) => group.length > 0)
    .map((group, at) => (
      <Fragment key={group[0].id}>
        {at > 0 && <DropdownMenuSeparator />}
        <DropdownMenuGroup>
          {group.map((action) => (
            <Item key={action.id} action={action} menu={menu} />
          ))}
        </DropdownMenuGroup>
      </Fragment>
    ));
}

function Item({ action, menu }: { action: MenuAction; menu: Menu }) {
  const { label, icon, choices, onChoose } = action;
  if (action.href) {
    return (
      <DropdownMenuLinkItem render={<a href={action.href} target="_blank" rel="noreferrer" />}>
        {icon}
        {label}
      </DropdownMenuLinkItem>
    );
  }
  if (!choices) {
    return (
      <DropdownMenuItem variant={action.removes ? "destructive" : "default"} onClick={() => menu.pick(() => action.onSelect?.())}>
        {icon}
        {label}
        {action.keys && (
          <DropdownMenuShortcut>
            <Keys keys={action.keys} joined />
          </DropdownMenuShortcut>
        )}
      </DropdownMenuItem>
    );
  }
  const choose = (value: string) => {
    menu.setOpen(false);
    onChoose?.(value);
  };
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        {icon}
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {!choices.length ? (
            <DropdownMenuItem disabled>{action.none}</DropdownMenuItem>
          ) : action.value !== undefined ? (
            <DropdownMenuRadioGroup value={action.value} onValueChange={choose}>
              {choices.map((choice) => (
                <DropdownMenuRadioItem key={choice.value} value={choice.value}>
                  {choice.icon}
                  {choice.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          ) : (
            choices.map((choice) => (
              <DropdownMenuItem key={choice.value} onClick={() => choose(choice.value)}>
                {choice.icon}
                <span className="truncate">{choice.label}</span>
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * For what a held thumb opens a menu on: the lift that ends the hold does
 * nothing more. Without this the browser follows it with a press and a click
 * where the finger was, which is now a link or the sheet's backdrop.
 */
export function useHold() {
  const touching = useRef(false);
  const held = useRef(false);
  return {
    /** The menu has opened: by the thumb, if there is one on the screen. */
    opened: () => {
      held.current = touching.current;
    },
    onTouchStart: () => {
      touching.current = true;
      held.current = false;
    },
    onTouchEnd: (event: React.TouchEvent) => {
      touching.current = false;
      if (held.current && event.cancelable) event.preventDefault();
    },
    onTouchCancel: () => {
      touching.current = false;
    },
    onClickCapture: (event: React.MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

/**
 * One thing with a menu at the pointer: a tag's chip, an item of the sidebar.
 * `children` is the thing itself, an element that takes a ref and props. A
 * list has one menu for all its rows (`Rows`).
 */
export function WithMenu({
  label,
  groups,
  asks,
  children,
}: {
  label: string;
  groups: MenuGroups;
  /**
   * For an area with things drawn in it, such as the graph: whether there is one under the pointer to open a menu for.
   * Its thumb's hold is then its own. Where there is none, the browser's menu opens as anywhere.
   */
  asks?: (event: React.MouseEvent) => boolean;
  children: React.ReactElement;
}) {
  const menu = useMenu();
  const { opened, ...hold } = useHold();
  return (
    <ContextMenu
      open={menu.open}
      onOpenChange={(open) => {
        if (open) opened();
        menu.setOpen(open);
      }}
      onOpenChangeComplete={(open) => !open && menu.settle()}
    >
      <ContextMenuTrigger
        render={children}
        {...hold}
        onTouchStart={(event) => {
          hold.onTouchStart();
          if (asks) event.preventBaseUIHandler();
        }}
        onContextMenu={(event) => {
          if (!asks || asks(event)) return;
          event.preventBaseUIHandler();
          if (!event.defaultPrevented) event.nativeEvent.stopImmediatePropagation();
        }}
      />
      <ContextMenuContent aria-label={label}>
        <MenuItems groups={groups} menu={menu} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** The same menu under a button, for the "…" of something that is not a row. */
export function MenuButton({ label, groups, trigger }: { label: string; groups: MenuGroups; trigger: React.ReactElement }) {
  const menu = useMenu();
  return (
    <DropdownMenu open={menu.open} onOpenChange={menu.setOpen} onOpenChangeComplete={(open) => !open && menu.settle()}>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="end" aria-label={label}>
        <MenuItems groups={groups} menu={menu} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
