"use client";

import { EditorView } from "@codemirror/view";
import { XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

import { iconName, KindIcon } from "@/components/shell/icons";
import { appKeys } from "@/components/command-menu/app-keys";
import { Keys, withMod } from "@/components/command-menu/keys";
import { isEditable } from "@/components/inbox/editable";
import { Button } from "@/components/ui/button";
import { DrawerClose, usePhoneWhileOpen } from "@/components/ui/drawer";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isPhone } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

// Which of a page's panels is open. A store outside React, as the bar's status
// is: the button that opens a panel is in the bar, and the panel is in the
// page under it.
let current: string | null = null;
const listeners = new Set<() => void>();
// The panels on the page now, by name. Only these are remembered and stand
// beside the page; a finder that borrows the store to open and close is neither.
const mounted = new Map<string, number>();
// Those of them that open with their page. Such a page can hold a second panel, which takes the first one's place while it is open.
const firsts = new Set<string>();
// The panel that was open when a finder opened over it.
let under: string | null = null;
// The field on this page that last had the caret, to give it back when the panel closes.
let field: HTMLElement | null = null;

function noteField(event: FocusEvent) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !isEditable(target)) return;
  // The page's own fields: not one in the panel, nor in a menu or dialog over the page.
  if (target.closest("[data-side-panel], [role=dialog], [role=menu], [role=listbox]")) return;
  field = target;
}

/** Puts the caret back where the writer was typing on this page, or failing that on the bar's button for the panel. */
function giveBack() {
  if (field?.isConnected && field.checkVisibility()) {
    // An editor is focused through CodeMirror, which puts its own caret back.
    const editor = EditorView.findFromDOM(field);
    if (editor) editor.focus();
    else field.focus();
    return;
  }
  document.querySelector<HTMLElement>("[data-details-toggle]")?.focus();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function tell() {
  for (const listener of listeners) listener();
}

/** Where this device keeps whether a panel was left open. A note's is where it has always been. */
const memory = (name: string) => `hone:${name}-details`;

/** Whether a panel opens with its page: as it was left, or before it has been opened or closed, by `atFirst` where there is room for it. */
function opensWithPage(name: string, atFirst: boolean) {
  let left: string | null = null;
  try {
    left = window.localStorage.getItem(memory(name));
  } catch {
    // Private browsing: as if it had never been opened or closed.
  }
  return left === "open" || (atFirst && left !== "closed" && hasRoom());
}

function remember(name: string, open: boolean) {
  try {
    window.localStorage.setItem(memory(name), open ? "open" : "closed");
  } catch {
    // Private browsing: it is remembered for this page only.
  }
}

/** The panel that stands beside the page, a finder over it or not. */
function standing(): string | null {
  const name = current !== null && !mounted.has(current) ? under : current;
  return name !== null && mounted.has(name) ? name : null;
}

/**
 * Says on the document that a panel stands beside the page, so the page's
 * column can step aside in CSS (`details-open:`) with no render between.
 * `instant` drops the slide, for the key.
 */
function paint(instant = false) {
  const root = document.documentElement;
  const name = standing();
  if (name !== null && !isPhone()) root.dataset.details = name;
  else delete root.dataset.details;
  root.toggleAttribute("data-details-instant", instant);
}

function change(name: string | null, how: "pointer" | "key" = "pointer") {
  if (current === name) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  // Closing with the cursor inside the panel hands it back to the page.
  if (name === null && active?.closest("[data-side-panel]")) giveBack();
  if (name !== null && !mounted.has(name)) {
    // A finder over the page: the panel stays where it is under it.
    under = standing();
    current = name;
  } else if (name === null && current !== null && !mounted.has(current)) {
    current = standing();
    under = null;
  } else {
    // A phone's sheet is opened each time it is wanted; only a panel beside the page is remembered.
    if (!isPhone()) {
      if (name !== null) remember(name, true);
      // Closing leaves the page with none. One opened in place of the page's first panel is only this page's, so the next still has the first.
      for (const other of mounted.keys()) if (other !== name && (name === null || !firsts.has(other))) remember(other, false);
    }
    current = name;
    under = null;
  }
  paint(how === "key");
  tell();
}

/** Opens the panel with this name, or with null closes whichever is open. */
export function showPanel(name: string | null) {
  change(name);
}

/** Opens the panel, or closes it if it is the one open. A key does it at once; a press slides it. */
export function togglePanel(name: string, how: "pointer" | "key" = "pointer") {
  change(current === name ? null : name, how);
}

/** Closes this panel if it is the one open. */
export function closePanel(name: string) {
  if (current === name) change(null);
}

/** The name of the panel that is open, if any. */
export function usePanel() {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}

const never = () => () => {};

/** Whether this is the page the server sent, as it was sent: true there and while React takes it up, false ever after. */
export function useFromServer() {
  return useSyncExternalStore(never, () => false, () => true);
}

// The width at which a note's words have room beside the panel with the sidebar open too.
const roomQuery = "(min-width: 80rem)";

const hasRoom = () => typeof window.matchMedia !== "function" || window.matchMedia(roomQuery).matches;

function subscribeOpens(listener: () => void) {
  const stop = subscribe(listener);
  window.addEventListener("resize", listener);
  return () => {
    stop();
    window.removeEventListener("resize", listener);
  };
}

/** Whether a panel that opens with its page (`atFirst`) stands open here: not where the writer closed it, nor where it would cover the page's words. */
export function useOpensHere(name: string) {
  return useSyncExternalStore(subscribeOpens, () => !isPhone() && opensWithPage(name, true), () => true);
}

/**
 * The server draws every panel closed, without knowing. This runs as the page
 * is parsed, before it is painted, and says a panel left open is open, so
 * nothing slides or jumps on arrival. Only in the page the server sent: a
 * script React makes in the browser never runs, and there the panel already knows.
 */
function OpenIfLeftOpen({ name, atFirst }: { name: string; atFirst: boolean }) {
  if (!useFromServer()) return null;
  const script = `(function () {
  try {
    var left = localStorage.getItem(${JSON.stringify(memory(name))});
    if (${atFirst ? "!document.documentElement.dataset.details && " : ""}matchMedia("(min-width: 48rem)").matches && (left === "open"${atFirst ? ` || (left !== "closed" && matchMedia(${JSON.stringify(roomQuery)}).matches)` : ""}))
      document.documentElement.dataset.details = ${JSON.stringify(name)};
  } catch (e) {}
})();`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

/**
 * Puts a panel on the page: from here to when the page is left, it is the
 * one the key and the bar open, and it opens as it was left. Before the first
 * paint in the browser, so a page reached by a link has its column in place.
 */
function usePanelPlace(name: string, atFirst: boolean) {
  useLayoutEffect(() => {
    mounted.set(name, (mounted.get(name) ?? 0) + 1);
    document.addEventListener("focusin", noteField);
    if (atFirst) firsts.add(name);
    if ((current === null || (!atFirst && firsts.has(current))) && !isPhone() && opensWithPage(name, atFirst)) {
      current = name;
      tell();
    }
    paint();
    return () => {
      const others = (mounted.get(name) ?? 1) - 1;
      if (others > 0) mounted.set(name, others);
      else {
        mounted.delete(name);
        firsts.delete(name);
        if (under === name) under = null;
      }
      if (mounted.size === 0) {
        document.removeEventListener("focusin", noteField);
        field = null;
      }
      // Leaving the page closes nothing in memory: the panel is as it was left on the next one.
      if (current === name && others === 0) {
        // The page may be gone and its layout not: the panel it opens with comes back.
        current = isPhone() ? null : ([...firsts].find((first) => opensWithPage(first, true)) ?? null);
        tell();
      }
      // Once the page that takes this one's place is there: closed for a moment between them, its column would slide.
      queueMicrotask(paint);
    };
  }, [name, atFirst]);
}

/** A panel's place before its page arrives: the column already stands where it will, and nothing moves when the panel comes. */
export function PanelPlace({ name, atFirst = false }: { name: string; atFirst?: boolean }) {
  usePanelPlace(name, atFirst);
  return <OpenIfLeftOpen name={name} atFirst={atFirst} />;
}

/**
 * The one details panel (decisions 0049 and 0060): what stands beside a
 * page. A note's local graph, tags and links, an essay's outline, the board's order. On a computer
 * it stands at the page's right edge, under the bar, and the page stays in
 * use beside it; the page's column steps aside (`details-open:`), and an
 * essay's narrows where the room left is less than its width. Its button in the bar or Cmd or Ctrl+Shift+\ opens and
 * closes it, the key at once and without the slide; so does the × at its
 * head, and Escape with the cursor inside it, which puts the caret back in
 * the field on the page that last had it, or on the bar's button. Each panel stays as it was left, on this device. On a phone
 * it is a sheet from the bottom with the same head, opened each time.
 */
export function SidePanel({
  name,
  title,
  atFirst = false,
  className,
  children,
}: {
  name: string;
  title: string;
  /** Open on a computer until the writer closes it (0060). */
  atFirst?: boolean;
  /** A wider panel, where what it holds needs the room and the page has it. */
  className?: string;
  children?: React.ReactNode;
}) {
  const open = usePanel() === name;
  const phone = usePhoneWhileOpen(open);

  usePanelPlace(name, atFirst);
  // What it holds is drawn once it has been opened, and in the page the server sent, where it may have been left open.
  const fromServer = useFromServer();
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  const drawn = fromServer || open || opened;

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.repeat || event.defaultPrevented) return;
      if (!withMod(event, { shift: true }) || (event.code !== "Backslash" && event.key !== "\\" && event.key !== "|")) return;
      // With two panels on the page the first to hear it answers for both: it closes the one open, or opens the page's first.
      event.preventDefault();
      if (current !== null && !mounted.has(current)) return;
      togglePanel(current ?? [...firsts][0] ?? name, "key");
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [name]);

  if (phone) {
    return (
      <Sheet drawerOnPhone open={open} onOpenChange={(next) => !next && showPanel(null)}>
        <SheetContent showCloseButton={false}>
          {/* The same head as beside the page: the name and the close on one line. */}
          <div className="flex shrink-0 items-center justify-between gap-step-2 ps-step-4 pe-step-1">
            <SheetTitle className="flex items-center gap-step-2">
              <KindIcon name={iconName(title, "details")} />
              {title}
            </SheetTitle>
            <DrawerClose render={<Button variant="ghost" size="icon-tap" aria-label={`Close ${title.toLowerCase()}`} />}>
              <XIcon aria-hidden="true" />
            </DrawerClose>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-step-6 overflow-y-auto overscroll-contain px-step-4 pb-step-5">
            {children}
          </div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <aside
      aria-label={title}
      data-side-panel={name}
      inert={!open}
      // The script below may have opened it before React arrived.
      suppressHydrationWarning
      onKeyDown={(event) => {
        // Escape belongs first to whatever is open over the panel, which is drawn outside it.
        if (event.key !== "Escape" || event.defaultPrevented) return;
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        showPanel(null);
      }}
      className={cn(
        "fixed end-0 top-under-bar bottom-0 z-10 flex w-(--container-details) max-w-full flex-col border-s bg-background",
        "invisible translate-x-2 opacity-0 transition-[translate,opacity,visibility] duration-200 ease-out details-instant:transition-none motion-reduce:translate-x-0 rtl:-translate-x-2",
        "details-open:visible details-open:translate-x-0 details-open:opacity-100",
        className,
      )}
    >
      <OpenIfLeftOpen name={name} atFirst={atFirst} />
      <div className="flex h-bar shrink-0 items-center justify-between ps-step-5 pe-step-4">
        <h2 className="flex items-center gap-step-2 text-ui font-medium text-balance">
          <KindIcon name={iconName(title, "details")} />
          {title}
        </h2>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="bar"
                size="icon-sm"
                aria-label={`Close ${title.toLowerCase()}`}
                onClick={() => showPanel(null)}
              />
            }
          >
            <XIcon aria-hidden="true" strokeWidth={1.5} />
          </TooltipTrigger>
          <TooltipContent side="bottom">
            Close
            <Keys keys={appKeys.details.keys[0]} />
          </TooltipContent>
        </Tooltip>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-step-6 overflow-y-auto overscroll-contain px-step-5 pb-step-6">
        {drawn && children}
      </div>
    </aside>
  );
}
