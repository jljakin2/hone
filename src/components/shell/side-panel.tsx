"use client";

import { EditorView } from "@codemirror/view";
import { XIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";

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
// The field on this page that last had the caret, to give it back when the panel closes.
let field: HTMLElement | null = null;
// The panel opened by the way the writer came to this page, not by them: what they do with it here is not remembered.
let visiting = false;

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

function leftOpen(name: string) {
  try {
    return window.localStorage.getItem(memory(name)) === "open";
  } catch {
    return false;
  }
}

function remember(name: string, open: boolean) {
  try {
    if (open) window.localStorage.setItem(memory(name), "open");
    else window.localStorage.removeItem(memory(name));
  } catch {
    // Private browsing: it is remembered for this page only.
  }
}

/**
 * Says on the document that a panel stands beside the page, so the page's
 * column can step aside in CSS (`details-open:`) with no render between.
 * `instant` drops the slide, for the key.
 */
function paint(instant = false) {
  const root = document.documentElement;
  if (current !== null && mounted.has(current) && !isPhone()) root.dataset.details = current;
  else delete root.dataset.details;
  root.toggleAttribute("data-details-instant", instant);
}

function change(name: string | null, how: "pointer" | "key" = "pointer") {
  if (current === name) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  // Closing with the cursor inside the panel hands it back to the page.
  if (name === null && active?.closest("[data-side-panel]")) giveBack();
  // A phone's sheet is opened each time it is wanted; only a panel beside the page is remembered.
  if (!isPhone() && !visiting) {
    if (current !== null && mounted.has(current)) remember(current, false);
    if (name !== null && mounted.has(name)) remember(name, true);
  }
  current = name;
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
function useFromServer() {
  return useSyncExternalStore(never, () => false, () => true);
}

// The width at which a note's words have room beside the panel with the sidebar open too.
const roomQuery = "(min-width: 80rem)";

const hasRoom = () => typeof window.matchMedia !== "function" || window.matchMedia(roomQuery).matches;

function subscribeRoom(listener: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(roomQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/** Whether a panel that opens on arrival does so here, or would cover the page's words. */
export function useRoomBeside() {
  return useSyncExternalStore(subscribeRoom, hasRoom, () => true);
}

/**
 * The server draws every panel closed, without knowing. This runs as the page
 * is parsed, before it is painted, and says a panel left open is open, so
 * nothing slides or jumps on arrival. With `from`, an address that says it
 * comes from there opens the panel too, where there is room for it. Only in the page the server sent: a
 * script React makes in the browser never runs, and there the panel already knows.
 */
function OpenIfLeftOpen({ name, from }: { name: string; from?: string }) {
  if (!useFromServer()) return null;
  const script = `(function () {
  try {
    if (${from ? `(matchMedia(${JSON.stringify(roomQuery)}).matches && new URLSearchParams(location.search).get("from") === ${JSON.stringify(from)}) || ` : ""}(matchMedia("(min-width: 48rem)").matches && localStorage.getItem(${JSON.stringify(memory(name))}) === "open"))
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
function usePanelPlace(name: string, from?: string) {
  useLayoutEffect(() => {
    mounted.set(name, (mounted.get(name) ?? 0) + 1);
    document.addEventListener("focusin", noteField);
    visiting = from !== undefined && hasRoom() && new URLSearchParams(window.location.search).get("from") === from;
    if (current === null && !isPhone() && (visiting || leftOpen(name))) {
      current = name;
      tell();
    }
    paint();
    return () => {
      const others = (mounted.get(name) ?? 1) - 1;
      if (others > 0) mounted.set(name, others);
      else mounted.delete(name);
      if (mounted.size === 0) {
        visiting = false;
        document.removeEventListener("focusin", noteField);
        field = null;
      }
      // Leaving the page closes nothing in memory: the panel is as it was left on the next one.
      if (current === name && others === 0) {
        current = null;
        tell();
      }
      // Once the page that takes this one's place is there: closed for a moment between them, its column would slide.
      queueMicrotask(paint);
    };
  }, [name, from]);
}

/** A panel's place before its page arrives: the column already stands where it will, and nothing moves when the panel comes. */
export function PanelPlace({ name, from }: { name: string; /** What `from` in the address opens it on arrival. */ from?: string }) {
  usePanelPlace(name, from);
  return <OpenIfLeftOpen name={name} from={from} />;
}

/**
 * The one details panel (decision 0049): what a page holds until it is asked
 * for. A note's links, an essay's outline, the board's order. On a computer
 * it stands at the page's right edge, under the bar, and the page stays in
 * use beside it; the page's column steps aside (`details-open:`) and never
 * changes width. Its button in the bar or Cmd or Ctrl+Shift+\ opens and
 * closes it, the key at once and without the slide; so does the × at its
 * head, and Escape with the cursor inside it, which puts the caret back in
 * the field on the page that last had it, or on the bar's button. Each panel stays as it was left, on this device. On a phone
 * it is a sheet from the bottom with the same head, opened each time.
 */
export function SidePanel({
  name,
  title,
  from,
  className,
  children,
}: {
  name: string;
  title: string;
  /** What `from` in the address opens it on arrival. */
  from?: string;
  /** A wider panel, where what it holds needs the room and the page has it. */
  className?: string;
  children?: React.ReactNode;
}) {
  const open = usePanel() === name;
  const phone = usePhoneWhileOpen(open);

  usePanelPlace(name, from);
  // What it holds is drawn once it has been opened, and in the page the server sent, where it may have been left open.
  const fromServer = useFromServer();
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  const drawn = fromServer || open || opened;

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.repeat || event.defaultPrevented) return;
      if (!withMod(event, { shift: true }) || (event.code !== "Backslash" && event.key !== "\\" && event.key !== "|")) return;
      event.preventDefault();
      togglePanel(name, "key");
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
            <SheetTitle>{title}</SheetTitle>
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
      data-side-panel=""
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
      <OpenIfLeftOpen name={name} from={from} />
      <div className="flex h-bar shrink-0 items-center justify-between ps-step-4 pe-step-2">
        <h2 className="text-ui font-medium text-balance">{title}</h2>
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
      <div className="flex min-h-0 flex-1 flex-col gap-step-6 overflow-y-auto overscroll-contain px-step-4 pb-step-6">
        {drawn && children}
      </div>
    </aside>
  );
}
