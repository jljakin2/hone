"use client";

import { CopyIcon, EllipsisIcon, LinkIcon, PanelRightIcon, Trash2Icon } from "lucide-react";
import { createContext, use, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { appKeys } from "@/components/command-menu/app-keys";
import { Keys, withMod } from "@/components/command-menu/keys";
import { frameBarEndId } from "@/components/app-frame/frame-skeleton";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isPhone, useIsMobile } from "@/hooks/use-mobile";
import { capital, type Thing } from "@/lib/notes/kinds";
import { cn } from "@/lib/utils";

import { useDeleteNote } from "./note-shell";
import { noteStore } from "./note-store";

// Whether the writer left the details open, on this device.
const storageKey = "hone:note-details";
const listeners = new Set<() => void>();

function isLeftOpen() {
  try {
    return window.localStorage.getItem(storageKey) === "open";
  } catch {
    return false;
  }
}

function leaveOpen(open: boolean) {
  try {
    if (open) window.localStorage.setItem(storageKey, "open");
    else window.localStorage.removeItem(storageKey);
  } catch {
    // Private browsing: it is remembered for this page only.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

// The server draws the page closed, without knowing. This runs as the page is
// parsed, before it is painted, and opens the details if that is how the
// writer left them, so nothing slides or jumps on arrival.
const openIfLeftOpen = `(function (page) {
  try {
    if (page && localStorage.getItem("${storageKey}") === "open") page.dataset.details = "open";
  } catch (e) {}
})(document.currentScript.parentElement);`;

const never = () => () => {};

/**
 * The script, in the page the server sent and nowhere else. A page drawn in the
 * browser already knows how the details were left, and a script React makes there never runs.
 */
function OpenIfLeftOpen() {
  const fromServer = !useSyncExternalStore(never, () => true, () => false);
  return fromServer ? <script dangerouslySetInnerHTML={{ __html: openIfLeftOpen }} /> : null;
}

/** What the note's editor lends its page's controls: its words as they are now, and a way to send them at once. */
export type NoteHandle = { flush: () => void; text: () => string; thing: Thing };

const pageClass = "group/note @container/note relative flex min-h-full flex-1 flex-col overflow-x-clip";
const columnClass = cn(
  // The words' line holds 65 to 75 characters at every size: 580px of 17px type, then 620px of 18px, and on a
  // large screen 700px of 20px. The title grows with them. A margin either side that a phone keeps.
  "mx-auto flex w-full max-w-155 flex-1 flex-col px-5 pt-6 pb-24 text-reading [--title-size:var(--text-2xl)] md:[--title-size:var(--text-3xl)] @min-[52rem]/note:pt-12",
  "@min-[64rem]/note:max-w-165 @min-[64rem]/note:[--reading-size:1.125rem] @min-[64rem]/note:[--title-size:2.125rem] @min-[64rem]/note:[--reading-leading:1.7]",
  "@min-[90rem]/note:max-w-185 @min-[90rem]/note:pt-16 @min-[90rem]/note:[--reading-size:1.25rem] @min-[90rem]/note:[--title-size:2.5rem] @min-[90rem]/note:[--reading-leading:1.65]",
  // Where there is room for both, the column moves to the middle of what the panel leaves.
  "transition-[translate] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-data-instant/note:transition-none motion-reduce:transition-none",
  "@min-[64rem]/note:group-data-[details=open]/note:-translate-x-48 @min-[84rem]/note:group-data-[details=open]/note:-translate-x-75",
);

/** The page before its note arrives: the column where it will be, moved over already if the details were left open. */
export function NotePageFrame({ children }: { children: React.ReactNode }) {
  const leftOpen = useSyncExternalStore(subscribe, isLeftOpen, () => false);
  return (
    <div data-note-frame="" data-details={leftOpen ? "open" : undefined} suppressHydrationWarning className={pageClass}>
      <OpenIfLeftOpen />
      <div className={columnClass}>{children}</div>
    </div>
  );
}

type Details = {
  open: boolean;
  /** How many things the details hold, said on the button. */
  count: number;
  toggle: (how?: "pointer" | "key") => void;
  editor: NoteHandle | null;
  setEditor: (editor: NoteHandle | null) => void;
};

const DetailsContext = createContext<Details | null>(null);

function useDetails(): Details {
  const details = use(DetailsContext);
  if (!details) throw new Error("The details belong to a note's page.");
  return details;
}

/** The editor on this page says what its "…" menu acts on. An editor on no page says it to no one. */
export function useNoteHandle(handle: NoteHandle) {
  const setEditor = use(DetailsContext)?.setEditor;
  const { flush, text, thing } = handle;
  useEffect(() => {
    if (!setEditor) return;
    setEditor({ flush, text, thing });
    return () => setEditor(null);
  }, [setEditor, flush, text, thing]);
}

/**
 * The page of one primitive, source or capture: its title and words in one
 * reading column in the middle of the page, and nothing beside them. What it
 * is tied to (its links, the atomic essays that use it, a source's
 * primitives) is one press away, in a panel on the right that the column
 * makes room for by moving over, never by changing width, so no line of the
 * words breaks anew. Left open, it is open on the next note too. On a phone
 * the details are a sheet from the bottom. Cmd or Ctrl+Shift+\ does the
 * same from the keyboard, at once and without the slide.
 */
export function NotePage({
  noteId,
  count,
  details,
  children,
}: {
  /** The note whose saving is reported and whose "…" menu shows. A capture has neither: its card has its own. */
  noteId?: string;
  count: number;
  /** What the panel holds. */
  details: React.ReactNode;
  /** The reading column. */
  children: React.ReactNode;
}) {
  const leftOpen = useSyncExternalStore(subscribe, isLeftOpen, () => false);
  const [sheet, setSheet] = useState(false);
  // A phone has the sheet and no panel: what was left open on a computer is not open here.
  const phone = useIsMobile();
  // A press slides the panel; the key, used many times a day, does not.
  const [instant, setInstant] = useState(false);
  const [editor, setEditor] = useState<NoteHandle | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const toggle = useCallback((how: "pointer" | "key" = "pointer") => {
    if (isPhone()) {
      setSheet((now) => !now);
      return;
    }
    const next = !isLeftOpen();
    const active = document.activeElement;
    // Closing with the cursor inside the panel hands it back to the button that opened it.
    if (!next && active instanceof HTMLElement && panel.current?.contains(active)) {
      (opener.current ?? page.current?.querySelector<HTMLElement>("[data-details-toggle]"))?.focus();
    }
    if (next && active instanceof HTMLElement) opener.current = active;
    setInstant(how === "key");
    leaveOpen(next);
  }, []);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || event.repeat) return;
      if (!withMod(event, { shift: true }) || (event.code !== "Backslash" && event.key !== "\\" && event.key !== "|")) return;
      // Pages the router keeps for Back are still in the document, hidden: only the one on screen answers.
      if (!page.current?.checkVisibility()) return;
      event.preventDefault();
      toggle("key");
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [toggle]);

  return (
    <DetailsContext value={{ open: phone ? sheet : leftOpen, count, toggle, editor, setEditor }}>
      <div
        ref={page}
        data-note-page=""
        data-details={leftOpen ? "open" : undefined}
        data-instant={instant ? "" : undefined}
        // The script below may have opened it before React arrived.
        suppressHydrationWarning
        className={pageClass}
      >
        <OpenIfLeftOpen />
        <BarEnd>
          {noteId && <SaveStatus id={noteId} />}
          <DetailsToggle />
          {noteId && <NoteMenu />}
        </BarEnd>
        <div data-note-column="" className={columnClass}>
          {children}
        </div>
        <aside
          ref={panel}
          aria-label="Details"
          inert={!leftOpen}
          className={cn(
            "absolute inset-y-0 end-0 z-10 w-96 border-s bg-background max-md:hidden @min-[84rem]/note:w-150",
            // Over the words where there is not room for both.
            "@max-[64rem]/note:shadow-xl",
            "invisible translate-x-full opacity-0 transition-[translate,opacity,visibility] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-data-instant/note:transition-none motion-reduce:translate-x-0 motion-reduce:transition-[opacity,visibility] motion-reduce:duration-150 rtl:-translate-x-full",
            "group-data-[details=open]/note:visible group-data-[details=open]/note:translate-x-0 group-data-[details=open]/note:opacity-100",
          )}
        >
          <div className="sticky top-0 flex max-h-dvh flex-col">
            <h2 className="sr-only">Details</h2>
            <div className="flex min-h-0 flex-col gap-8 overflow-y-auto overscroll-contain px-5 pt-6 pb-10">{details}</div>
          </div>
        </aside>
        <Drawer open={sheet} onOpenChange={setSheet}>
          <DrawerContent>
            <DrawerTitle className="sr-only">Details</DrawerTitle>
            <div className="flex min-h-0 flex-col gap-8 overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(--spacing(6),env(safe-area-inset-bottom))]">
              {sheet && details}
            </div>
          </DrawerContent>
        </Drawer>
      </div>
    </DetailsContext>
  );
}

/**
 * The note's own controls, put at the right end of the app's top bar, where a
 * page's controls go. Only the page on screen has them there: one the router
 * keeps for Back gives the place up. Outside the app's frame they stay with the page.
 */
function BarEnd({ children }: { children: React.ReactNode }) {
  // The controls are drawn into an element of their own, which is put in the bar while this page is the one on screen.
  const [host] = useState(() => {
    if (typeof document === "undefined") return null;
    const element = document.createElement("div");
    element.className = "flex items-center gap-1 text-sm";
    return element;
  });
  // A portal cannot be part of the page the server sent: the controls arrive with the page's script.
  const fromServer = !useSyncExternalStore(never, () => true, () => false);
  const here = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!host) return;
    (document.getElementById(frameBarEndId) ?? here.current)?.append(host);
    return () => host.remove();
  }, [host]);
  return (
    <>
      <div ref={here} className="flex justify-end px-3 empty:hidden" />
      {host && !fromServer && createPortal(children, host)}
    </>
  );
}

/** Opens and closes the details. It says how many things they hold, so a note tied to nothing reads as that at a glance. */
function DetailsToggle() {
  const { open, count, toggle } = useDetails();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            data-details-toggle=""
            variant="muted"
            size="tap"
            aria-label={`${open ? "Hide" : "Show"} details${count ? `, ${count} inside` : ""}`}
            aria-pressed={open}
            aria-keyshortcuts="Meta+Shift+Backslash Control+Shift+Backslash"
            onClick={() => toggle()}
          />
        }
      >
        <PanelRightIcon aria-hidden="true" className="size-4" />
        {count > 0 && <span className="text-xs tabular-nums">{count > 99 ? "99+" : count}</span>}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {open ? "Hide details" : "Show details"}
        <Keys keys={appKeys.details.keys[0]} />
      </TooltipContent>
    </Tooltip>
  );
}

const retrying = "Not saved yet. Retrying.";

/** Said only when a save is failing: why it was refused for good, or that it is being tried again. The words stay on the page and in this browser. */
function SaveStatus({ id }: { id: string }) {
  const status = useSyncExternalStore(
    noteStore.onRetrying,
    () => noteStore.refusalOf(id) ?? (noteStore.isRetrying(id) ? retrying : null),
    () => null,
  );
  if (!status) return null;
  return (
    <p role="status" className={cn("max-w-72 px-1.5 text-end text-xs text-pretty text-muted-foreground", status !== retrying && "text-destructive")}>
      {status}
    </p>
  );
}

/**
 * The "…" menu: what can be done with the whole note. The details first,
 * with their key; then the two things to copy; and deleting last, apart and
 * in the colour of something that removes.
 */
function NoteMenu() {
  const { open, toggle, editor } = useDetails();
  const remove = useDeleteNote();
  const [copied, setCopied] = useState<"link" | "text" | null>(null);
  const thing = editor?.thing ?? "primitive";

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  function copy(what: "link" | "text") {
    const text = what === "link" ? window.location.href.split(/[?#]/)[0] : (editor?.text() ?? "");
    void navigator.clipboard?.writeText(text).then(
      () => setCopied(what),
      () => setCopied(null),
    );
  }

  return (
    <>
      {/* Said where the menu was, for the two seconds it is news. */}
      <span aria-live="polite" className="order-first px-1.5 text-xs text-muted-foreground">
        {copied === "link" ? "Link copied" : copied === "text" ? "Text copied" : ""}
      </span>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={<Button variant="muted" size="icon" aria-label={`${capital(thing)} actions`} className="max-md:size-11" />}
              />
            }
          >
            <EllipsisIcon aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent side="bottom">More</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => toggle("key")}>
              <PanelRightIcon />
              {open ? "Hide details" : "Show details"}
              {/* A phone has no such key. */}
              <DropdownMenuShortcut className="max-md:hidden">
                <Keys keys={appKeys.details.keys[0]} joined />
              </DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => copy("link")}>
              <LinkIcon />
              Copy link
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!editor} onClick={() => copy("text")}>
              <CopyIcon />
              Copy text
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                editor?.flush();
                remove(thing);
              }}
            >
              <Trash2Icon />
              Delete {thing}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** For the page's own words, where they offer the details by name. */
export function useDetailsToggle() {
  const details = use(DetailsContext);
  return { open: details?.open ?? false, toggle: details?.toggle ?? (() => {}) };
}
