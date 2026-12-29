"use client";

import { DownloadIcon, CircleHelpIcon, CornerDownLeftIcon, LogOutIcon, type LucideIcon, PanelLeftIcon, PlusIcon, SquarePenIcon, SunMoonIcon, UploadIcon } from "lucide-react";
import { cn } from "cn";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";

import { iconName, icons, KindIcon } from "@/components/shell/icons";
import { appKeys } from "@/components/command-menu/app-keys";
import { noteVisit, readFindIndex, recentKeys, useFindIndex } from "@/components/command-menu/find-store";
import { Keys, withMod } from "@/components/command-menu/keys";
import { openKeysPanel, touchOnly } from "@/components/command-menu/keys-panel";
import { health } from "@/components/health/lists";
import { holdKeys, isEditable, openCapture } from "@/components/inbox/editable";
import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { useSidebar } from "@/components/ui/sidebar";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { leave } from "@/lib/auth/leave";
import { notLinked } from "@/lib/notes/note-input";
import { noteTextColumns, noteWords } from "@/lib/pieces/queries";
import { excerpt, find, type FoundKind, type Indexed, matchedParts, nameScore, prefixQuery, wordsOf } from "@/lib/search/find";
import { savedBeforeLeaving } from "@/lib/save-before-leaving";
import { createClient } from "@/lib/supabase/client";

let opener: (() => void) | null = null;

// What had the cursor when the menu opened, for a command that opens something
// after it, such as the keys panel, to give the cursor back to.
let before: Element | null = null;
const remember = () => {
  before = document.activeElement;
};

/** Opens the command menu, from the sidebar's Search row. */
export function openCommandMenu() {
  opener?.();
}

/** A kind's heading, as the sidebar names where it is kept. */
const headings: Record<FoundKind, string> = {
  primitive: "Primitives",
  source: "Sources",
  essay: "Atomic Essays",
  capture: "Inbox",
  tag: "Tags",
};
const plurals: Record<FoundKind, string> = {
  primitive: "primitives",
  source: "sources",
  essay: "atomic essays",
  capture: "captures",
  tag: "tags",
};

// How many of a kind show before the rest are asked for, and how many then.
const shownOfEach = 5;
const shownAlone = 8;
const shownAtMost = 50;
const recentShown = 5;
// A search inside the words waits for typing to rest, and for enough letters to mean something.
const wordsAfter = 250;
const wordsFrom = 3;
const wordsShown = 5;

type Action = {
  id: string;
  label: string;
  /** Other words it answers to. */
  also?: string;
  icon: LucideIcon;
  keys?: string;
  /** Where it goes, for one that is a page: it can open in a new tab. */
  href?: string;
  run: () => void;
};

/** Letters and digits in lower case with a space before each word, as the index keeps a name. */
const asKept = (text: string) => ` ${wordsOf(text).join(" ")}`;

// Whether back or forward is waiting on a save, so a key held down goes once.
let going = false;

/**
 * Back or forward by key, from anywhere, mid-sentence too. Every open field's
 * words are saved before the page changes; a field other than a Markdown one,
 * such as the claim, is left first, as a click elsewhere would. If a save
 * fails, the page stays, with the cursor where it was, and the field says
 * why; the key goes once the save has landed. The browser's own back button
 * is still the way out.
 */
async function goBy(way: "back" | "forward", router: ReturnType<typeof useRouter>) {
  if (going) return;
  going = true;
  const from = location.href;
  const active = document.activeElement;
  const field =
    active instanceof HTMLElement && isEditable(active) && !active.closest('[data-slot="markdown-field"]') ? active : null;
  field?.blur();
  try {
    const saved = await savedBeforeLeaving();
    if (location.href !== from) return;
    if (!saved) {
      field?.focus();
      return;
    }
    if (way === "back") router.back();
    else router.forward();
  } finally {
    going = false;
  }
}

/** Whether a menu, or a dialog other than the capture, is open over the page. */
function overlayOpen() {
  return document.querySelector('[role="dialog"]:not([data-capture-dialog]):not([data-slot="toast"]), [role="alertdialog"], [role="menu"]') !== null;
}

type Row =
  | { is: "found"; value: string; one: Indexed; line?: string; marked?: string[] }
  | { is: "action"; value: string; action: Action }
  | { is: "more"; value: string; kind: FoundKind; count: number };

type Section = { id: string; heading?: string; rows: Row[]; note?: string };

/**
 * The command menu (decisions 0030 and 0051): Cmd or Ctrl+K or P, from
 * anywhere, even mid-sentence, opens one field that finds every primitive,
 * source, atomic essay, capture and tag by its name or its first line, and
 * runs commands. What it searches is already in the browser, so each key
 * narrows the list at once. Empty, it shows what was open last, then what can
 * be done and every page. Escape puts the cursor back where it was. Here too
 * are the app's other keys: the sidebar, the theme, and back and forward.
 */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // The row the arrows are on; none of the rows shown, it is the first.
  const [selected, setSelected] = useState("");
  // The kind whose every match is shown.
  const [more, setMore] = useState<FoundKind | null>(null);
  // What was open last, read each time the menu opens.
  const [recent, setRecent] = useState<string[]>([]);
  // Notes that hold the search inside their words, asked for once typing rests.
  const [inWords, setInWords] = useState<{ search: string; notes: { key: string; line?: string; marked?: string[] }[] } | null>(null);
  // What runs once the menu has closed and given the cursor back, so a capture it opens keeps it.
  const [afterClose, setAfterClose] = useState<(() => void) | null>(null);
  const later = (run: () => void) => setAfterClose(() => run);
  const list = useRef<HTMLDivElement>(null);
  const isOpen = useRef(false);
  const router = useRouter();
  const { index, failed } = useFindIndex();
  const keyboard = useKeyboardInset();
  const { resolvedTheme, setTheme } = useTheme();
  const { toggleSidebar, state, isMobile, openMobile } = useSidebar();
  const sidebarShown = isMobile ? openMobile : state === "expanded";
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";

  const go = (id: string, label: string, icon: LucideIcon, href: string, also?: string): Action => ({
    id,
    label,
    icon,
    href,
    also,
    run: () => router.push(href),
  });
  const commands: { id: string; heading: string; items: Action[] }[] = [
    {
      id: "actions",
      heading: "Actions",
      items: [
        {
          id: "new-note",
          label: "New capture",
          also: "add note inbox",
          icon: SquarePenIcon,
          keys: appKeys.newNote.keys[0],
          run: () => later(openCapture),
        },
        go("new-piece", "New essay", icons["atomic essay"], "/pieces/new", "start atomic write"),
      ],
    },
    {
      id: "go",
      heading: "Go to",
      items: [
        go("home", "Home", icons.home, "/", "start"),
        go("inbox", "Inbox", icons.inbox, "/inbox", "captures"),
        go("sources", "Sources", icons.source, "/sources", "books articles podcasts"),
        go("notecards", "Primitives", icons.primitive, "/notecards", "notes ideas quotes questions stories experiments"),
        go("essays", "Atomic Essays", icons["atomic essay"], "/essays", "pieces writing"),
        go("tags", "Tags", icons.tag, "/tags"),
        go("graph", "Graph", icons.graph, "/graph", "map links"),
        go("not-linked", notLinked.label, icons["not linked"], notLinked.href, "primitives without links suggested unlinked"),
        go("health", health.label, icons.health, health.href, "graph work duplicates repeat one link tags used once numbers"),
        go("settings", "Settings", icons.settings, "/settings", "account preferences theme workspace"),
      ],
    },
    {
      id: "app",
      heading: "App",
      items: [
        {
          id: "theme",
          label: nextTheme === "dark" ? "Switch to dark theme" : "Switch to light theme",
          also: "appearance colour color mode",
          icon: SunMoonIcon,
          keys: appKeys.theme.keys[0],
          run: () => later(() => setTheme(nextTheme)),
        },
        {
          id: "sidebar",
          label: sidebarShown ? "Hide sidebar" : "Show sidebar",
          also: "toggle collapse",
          icon: PanelLeftIcon,
          keys: appKeys.sidebar.keys[0],
          run: () => later(toggleSidebar),
        },
        // The keys panel hangs beside the workspace menu, which a phone does not show.
        ...(touchOnly()
          ? []
          : [
              {
                id: "shortcuts",
                label: "Keyboard shortcuts",
                also: "keys help",
                icon: CircleHelpIcon,
                keys: appKeys.shortcuts.keys[0],
                run: () => later(() => openKeysPanel(before)),
              },
            ]),
        go("import", "Import a vault", DownloadIcon, "/import", "obsidian markdown files"),
        go("export", "Export a vault", UploadIcon, "/export", "obsidian markdown download backup"),
        { id: "sign-out", label: "Sign out", also: "log out leave account", icon: LogOutIcon, run: () => void leave() },
      ],
    },
  ];

  // The keys, from anywhere in the app.
  const keys = useRef({ toggleSidebar, setTheme, nextTheme, router });
  useEffect(() => {
    keys.current = { toggleSidebar, setTheme, nextTheme, router };
    isOpen.current = open;
  });
  useEffect(() => {
    const show = () => {
      remember();
      // What changed since the last time is read while the writer looks at what is already here.
      readFindIndex();
      setRecent(recentKeys());
      setOpen(true);
    };
    opener = show;
    const press = (event: KeyboardEvent) => {
      // Mid-word in another language's input, the keys are the writer's.
      if (event.isComposing || event.keyCode === 229) return;
      const key = event.key.toLowerCase();
      if (withMod(event) && (key === "p" || key === "k")) {
        // Cmd or Ctrl+K on selected words is a link, which the editor has made.
        if (event.defaultPrevented) return;
        event.preventDefault();
        if (isOpen.current) setOpen(false);
        else show();
      } else if (withMod(event) && (event.code === "Backslash" || key === "\\")) {
        event.preventDefault();
        keys.current.toggleSidebar();
      } else if (withMod(event, { shift: true }) && (event.code === "KeyL" || key === "l")) {
        event.preventDefault();
        keys.current.setTheme(keys.current.nextTheme);
      } else if (withMod(event) && (event.code === "BracketLeft" || event.code === "BracketRight")) {
        if (event.defaultPrevented || overlayOpen()) return;
        event.preventDefault();
        void goBy(event.code === "BracketLeft" ? "back" : "forward", keys.current.router);
      }
    };
    window.addEventListener("keydown", press);
    // Read once the page has had the network to itself, so the first search waits for nothing.
    const first = setTimeout(readFindIndex, 1500);
    return () => {
      opener = null;
      clearTimeout(first);
      window.removeEventListener("keydown", press);
    };
  }, []);

  const query = search.trim();
  const words = useMemo(() => wordsOf(query), [query]);
  const searching = words.length > 0;
  const deep = open && words.join("").length >= wordsFrom;
  useEffect(() => {
    if (!deep) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      void createClient()
        .from("notes")
        .select(`id, ${noteTextColumns}`)
        .textSearch("search", prefixQuery(query), { config: "english" })
        .order("updated_at", { ascending: false })
        .limit(wordsShown * 4)
        .abortSignal(stop.signal)
        .then(({ data }) => {
          if (stop.signal.aborted) return;
          // The sentence that holds the word, so the row says why it is here.
          const notes = (data ?? []).map((note) => {
            const held = excerpt(noteWords(note), wordsOf(query));
            // Found in no sentence, the word is in the source, which the row names at its end.
            return { key: `note-${note.id}`, line: held?.text, marked: held?.words ?? wordsOf(query) };
          });
          setInWords({ search: query, notes });
        });
    }, wordsAfter);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [deep, query]);

  const found = useMemo(() => (index && searching ? find(index, query) : []), [index, searching, query]);
  const byKey = useMemo(() => new Map(index?.map((one) => [one.key, one])), [index]);

  const sections: Section[] = [];
  if (searching) {
    const alone = found.length === 1;
    for (const group of found) {
      const all = more === group.kind;
      const shown = group.items.slice(0, all ? shownAtMost : alone ? shownAlone : shownOfEach);
      // Found by its first line and not its name, the row shows the part of the line that holds the word.
      const rows: Row[] = shown.map((one) => ({
        is: "found",
        value: one.key,
        one,
        line: (one.line && !nameScore(one.inTitle, words) && excerpt(one.line, words)?.text) || one.line,
      }));
      if (!all && group.items.length > shown.length) rows.push({ is: "more", value: `more-${group.kind}`, kind: group.kind, count: group.items.length });
      sections.push({
        id: group.kind,
        heading: headings[group.kind],
        rows,
        note: all && group.items.length > shownAtMost ? `The first ${shownAtMost} of ${group.items.length.toLocaleString("en-GB")}. Type more to narrow them.` : undefined,
      });
    }
    // Notes that hold the words inside them, under everything found by name.
    const named = new Set(found.flatMap((group) => group.items.map((one) => one.key)));
    const inside: Row[] = (inWords?.search === query ? inWords.notes : [])
      .filter((note) => !named.has(note.key))
      .flatMap((note) => {
        const one = byKey.get(note.key);
        return one ? [{ is: "found" as const, value: `in-${one.key}`, one, line: note.line ?? one.line, marked: note.marked }] : [];
      })
      .slice(0, wordsShown);
    if (inside.length) sections.push({ id: "words", heading: "In the words", rows: inside });

    // Then what can be done, in the order the empty menu has it. No search moves a group.
    for (const group of commands) {
      const hits = group.items
        .map((action) => {
          const named = nameScore(asKept(action.label), words);
          const also = asKept(`${action.label} ${action.also ?? ""}`);
          return { action, score: named || (words.every((word) => also.includes(` ${word}`)) ? 1 : 0) };
        })
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score);
      if (hits.length) sections.push({ id: group.id, heading: group.heading, rows: hits.map(({ action }) => ({ is: "action", value: action.id, action })) });
    }
  } else {
    // What was open last; a writer who has opened nothing yet sees what changed last.
    const opened = recent.flatMap((key) => byKey.get(key) ?? []);
    const changed = (index ?? [])
      .filter((one) => one.at && !opened.includes(one))
      .sort((a, b) => b.at!.localeCompare(a.at!))
      .slice(0, recentShown);
    const rows = [...opened, ...changed].slice(0, recentShown);
    if (rows.length) sections.push({ id: "recent", heading: "Recent", rows: rows.map((one) => ({ is: "found", value: one.key, one })) });
    for (const group of commands) {
      sections.push({ id: group.id, heading: group.heading, rows: group.items.map((action) => ({ is: "action", value: action.id, action })) });
    }
  }

  if (searching) {
    // What was plainly asked for goes above the groups, so Enter goes there: a page or a command whose name starts with
    // what was typed ("gra" is the Graph), or else a thing whose name is exactly it. It is not shown again lower down.
    const typed = ` ${words.join(" ")}`;
    const all = sections.flatMap((section) => section.rows);
    const top =
      all.find((row) => row.is === "action" && asKept(row.action.label).startsWith(typed)) ??
      all.find((row) => row.is === "found" && row.one.inTitle === typed);
    if (top) {
      for (const section of sections) section.rows = section.rows.filter((row) => row !== top);
      sections.splice(0, sections.length, { id: "top", heading: "Top hit", rows: [top] }, ...sections.filter((section) => section.rows.length));
    }
  }

  const nothing = searching && sections.length === 0;
  // Until the library and the search inside the words have answered, nothing is said to be missing.
  const settled = index !== null && (!deep || inWords?.search === query);
  if (searching) {
    sections.push({
      id: "new",
      rows: [
        {
          is: "action",
          value: "capture-words",
          action: {
            id: "capture-words",
            label: "New capture with these words",
            icon: PlusIcon,
            run: () =>
              later(() => {
                // Typed into the capture as it opens, as words typed after N are.
                holdKeys([...query].map((key) => ({ key })));
                openCapture();
              }),
          },
        },
      ],
    });
  }

  const rows = sections.flatMap((section) => section.rows);
  const value = rows.some((row) => row.value === selected) ? selected : (rows[0]?.value ?? "");
  const total = found.reduce((sum, group) => sum + group.items.length, 0);

  const choose = (run: () => void) => {
    run();
    setOpen(false);
  };
  const hrefOf = (row: Row) => (row.is === "found" ? row.one.href : row.is === "action" ? row.action.href : undefined);
  // The foot names only what the keys do on the row they are on.
  const current = rows.find((row) => row.value === value);
  const enterDoes = (row: Row) =>
    row.is === "more" ? "Show all" : row.value === "capture-words" ? "New capture" : hrefOf(row) ? "Open" : "Run";

  function pick(row: Row) {
    if (row.is === "more") {
      setMore(row.kind);
      // The cursor goes on to the first of the rows that were hidden.
      const next = found.find((group) => group.kind === row.kind)?.items[shownOfEach];
      if (next) setSelected(next.key);
    } else if (row.is === "found") choose(() => router.push(row.one.href));
    else choose(row.action.run);
  }

  return (
    <>
      <Suspense fallback={null}>
        <Visits />
      </Suspense>
      <CommandDialog
        finder
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(now) => {
          if (now) return;
          // Each time it opens, it starts empty.
          setSearch("");
          setSelected("");
          setMore(null);
          setInWords(null);
          setAfterClose(null);
          afterClose?.();
        }}
        title="Search and commands"
        description="Find a primitive, a source, an atomic essay, a capture or a tag, or run a command."
        className="sm:max-w-2xl"
      >
        <Command
          shouldFilter={false}
          vimBindings={false}
          loop
          value={value}
          onValueChange={setSelected}
          variant="finder"
          style={{ paddingBottom: keyboard || undefined }}
          onKeyDown={(event) => {
            // Cmd or Ctrl+Enter opens a page in a new tab and leaves this one as it is.
            if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
            event.preventDefault();
            const href = current && hrefOf(current);
            if (href) window.open(href, "_blank", "noopener");
            else if (current) pick(current);
          }}
        >
          <div className="flex h-bar shrink-0 items-center gap-step-1 border-b ps-step-2 pe-step-3 max-md:h-14 max-md:pe-step-1">
            <div className="min-w-0 flex-1">
              <CommandInput
                variant="inline"
                value={search}
                onValueChange={(next) => {
                  setSelected("");
                  setMore(null);
                  setSearch(next);
                  if (list.current) list.current.scrollTop = 0;
                }}
                placeholder="Find anything, or type a command"
                aria-label="Find a primitive, a source, an atomic essay, a capture or a tag, or type a command"
              />
            </div>
            <Kbd aria-hidden="true" className="max-md:hidden pointer-coarse:hidden">
              esc
            </Kbd>
            <Button type="button" variant="ghost" size="tap" className="md:hidden" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
          <CommandList ref={list} className="max-h-none min-h-0 flex-1 md:h-[min(30rem,calc(100dvh-24vh-5.25rem))] md:flex-none">
            {nothing && settled && (
              <div className="flex flex-col gap-step-1 px-step-3 pt-step-2 pb-step-1">
                <p className="text-ui font-medium text-pretty wrap-anywhere">Nothing matches “{query}”</p>
                <p className="text-caption text-pretty text-muted-foreground">Search reads names and first lines, then the words inside.</p>
              </div>
            )}
            {sections.map((section) => (
              <CommandGroup key={section.id} heading={section.heading}>
                {section.rows.map((row) =>
                  row.is === "found" ? (
                    <FoundRow key={row.value} row={row} words={words} onSelect={() => pick(row)} />
                  ) : row.is === "more" ? (
                    <CommandItem key={row.value} value={row.value} onSelect={() => pick(row)} quiet>
                      <KindIcon name={iconName(row.kind)} />
                      All {row.count.toLocaleString("en-GB")} {plurals[row.kind]}
                    </CommandItem>
                  ) : (
                    <CommandItem key={row.value} value={row.value} onSelect={() => pick(row)}>
                      <row.action.icon aria-hidden="true" strokeWidth={1.5} className="text-muted-foreground" />
                      <span className="truncate">{row.action.label}</span>
                      {row.value === "capture-words" && <span className="min-w-0 flex-1 truncate text-muted-foreground">“{query}”</span>}
                      {row.action.keys && (
                        <CommandShortcut className="pointer-coarse:hidden">
                          <Keys keys={row.action.keys} />
                        </CommandShortcut>
                      )}
                    </CommandItem>
                  ),
                )}
                {section.note && <p className="px-2 py-step-2 text-caption text-pretty text-muted-foreground">{section.note}</p>}
              </CommandGroup>
            ))}
            {failed && (
              <p role="alert" className="px-2 py-step-2 text-ui text-pretty text-muted-foreground">
                Your library could not be read, so only commands are here. Close this and open it again to retry.
              </p>
            )}
            {searching && !index && !failed && <p className="px-2 py-step-2 text-ui text-muted-foreground">Reading your library…</p>}
          </CommandList>
          <p role="status" className="sr-only">
            {searching && settled ? (nothing ? `Nothing matches ${query}` : `${total.toLocaleString("en-GB")} found`) : ""}
          </p>
          <div aria-hidden="true" className="flex h-9 shrink-0 items-center gap-step-4 border-t px-step-3 text-caption text-muted-foreground max-md:hidden pointer-coarse:hidden">
            {rows.length > 1 && (
              <span className="flex items-center gap-step-2">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                Move
              </span>
            )}
            {current && (
              <span className="flex items-center gap-step-2">
                <Kbd>
                  <CornerDownLeftIcon />
                </Kbd>
                {enterDoes(current)}
              </span>
            )}
            {current && hrefOf(current) && (
              <span className="flex items-center gap-step-2">
                <Keys keys="Mod-↵" />
                New tab
              </span>
            )}
            {total > 0 && <span className="ms-auto tabular-nums">{total.toLocaleString("en-GB")} found</span>}
          </div>
        </Command>
      </CommandDialog>
    </>
  );
}

/** Keeps what was opened last, for the menu's Recent. The address comes with the request, so this waits in a boundary of its own. */
function Visits() {
  const pathname = usePathname();
  useEffect(() => noteVisit(pathname), [pathname]);
  return null;
}

/** One thing found: its name with the letters typed a little stronger, its first line under it, and what it is at the right. */
function FoundRow({ row, words, onSelect }: { row: Extract<Row, { is: "found" }>; words: string[]; onSelect: () => void }) {
  const { one, line } = row;
  const strong = (text: string, marked: string[]) =>
    matchedParts(text, marked).map((part, at) =>
      part.hit ? (
        <span key={at} className="font-semibold">
          {part.text}
        </span>
      ) : (
        part.text
      ),
    );
  return (
    <CommandItem value={row.value} onSelect={onSelect} className={line ? "items-start" : one.fact ? "max-md:items-start" : undefined}>
      {/* What it is: its own kind where the fact opens with one. */}
      <KindIcon name={one.kind === "essay" ? "atomic essay" : iconName(one.fact?.split(" · ")[0], iconName(one.kind))} className={line ? "mt-0.5" : one.fact ? "max-md:mt-0.5" : undefined} />
      <span className="flex min-w-0 flex-1 flex-col">
        {one.title ? (
          <span className="truncate">{strong(one.title, words)}</span>
        ) : (
          <span className="truncate text-muted-foreground italic">No claim yet</span>
        )}
        {(line || one.fact) && (
          <span className={cn("flex min-w-0 gap-1 text-caption text-muted-foreground", !line && "md:hidden")}>
            {/* A phone has no room at the right, so what it is leads the second line, and leaves the line most of it. */}
            {one.fact && <span className={cn("shrink-0 truncate md:hidden", line && "max-w-2/5")}>{row.marked ? strong(one.fact, row.marked) : one.fact}</span>}
            {one.fact && line && (
              <span aria-hidden="true" className="md:hidden">
                ·
              </span>
            )}
            {line && <span className="min-w-0 truncate">{strong(line, row.marked ?? words)}</span>}
          </span>
        )}
      </span>
      {one.fact && (
        <CommandShortcut fact className="max-w-56 max-md:hidden">
          {row.marked ? strong(one.fact, row.marked) : one.fact}
        </CommandShortcut>
      )}
    </CommandItem>
  );
}
