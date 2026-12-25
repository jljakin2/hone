"use client";

import { defaultFilter } from "cmdk";
import {
  CircleHelpIcon,
  FileTextIcon,
  FolderInputIcon,
  FolderOutputIcon,
  HouseIcon,
  InboxIcon,
  LogOutIcon,
  type LucideIcon,
  LibraryIcon,
  NotebookTextIcon,
  PanelLeftIcon,
  PenLineIcon,
  SearchIcon,
  SquarePenIcon,
  SunMoonIcon,
  TagsIcon,
  WaypointsIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";

import { appKeys } from "@/components/command-menu/app-keys";
import { Keys, withMod } from "@/components/command-menu/keys";
import { openKeysPanel, touchOnly } from "@/components/command-menu/keys-panel";
import { isEditable, openCapture } from "@/components/inbox/editable";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { leave } from "@/lib/auth/leave";
import { thingOf } from "@/lib/notes/kinds";
import { type FoundNote, type FoundPiece, recentNotes, searchMenu } from "@/lib/search/menu-search";
import { savedBeforeLeaving } from "@/lib/save-before-leaving";
import { createClient } from "@/lib/supabase/client";

// How long typing rests before the notes are searched.
const searchAfter = 150;

let opener: (() => void) | null = null;

// What had the cursor when the menu opened, for a command that opens something
// after it, such as the keys panel, to give the cursor back to.
let before: Element | null = null;
const remember = () => {
  before = document.activeElement;
};

/** Opens the command menu, from the search button. */
export function openCommandMenu() {
  opener?.();
}

const sections = { capture: "Inbox", source: "Sources", primitive: "Primitives", "atomic essay": "Atomic Essays" } as const;

/** The section of the app a result is kept in. */
const sectionOf = (note: FoundNote) => sections[thingOf(note.kind, note.inInbox)];

type Action = {
  id: string;
  label: string;
  icon: LucideIcon;
  keys?: string;
  run: () => void;
};

/** The search icon in the top bar, beside the sidebar's toggle. */
export function SearchButton({ className }: { className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button
            variant="ghost"
            size="icon-sm"
            aria-label="Search and commands"
            className={className}
            onClick={openCommandMenu}
          />}
      >
        <SearchIcon />
      </TooltipTrigger>
      <TooltipContent side="bottom">
        Search
        <Keys keys={appKeys.menu.keys[0]} />
      </TooltipContent>
    </Tooltip>
  );
}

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
  return document.querySelector('[role="dialog"]:not([data-capture-dialog]), [role="alertdialog"], [role="menu"]') !== null;
}

/**
 * Notion's command menu (decision 0030): Cmd or Ctrl+P or K, from anywhere,
 * even mid-sentence, opens one field that finds notes and essays and runs
 * commands. Escape puts the cursor back where it was. Here too are the app's
 * other keys: the sidebar, the theme, and back and forward.
 */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [recent, setRecent] = useState<FoundNote[]>([]);
  const [found, setFound] = useState<{ search: string; notes: FoundNote[]; pieces: FoundPiece[] } | null>(null);
  const [failed, setFailed] = useState(false);
  // The row the arrows are on.
  const [selected, setSelected] = useState("");
  // Whether the writer has moved with the arrows since they last typed:
  // results arriving late do not take the row they chose.
  const chosen = useRef(false);
  // Whether a command has the very name typed, so it stays the one Enter runs when the search comes back.
  const named = useRef(false);
  // Whether there is a search, so the recent notes, arriving late, are not what is shown.
  const searching = useRef(false);
  // What runs once the menu has closed and given the cursor back, so a capture it opens keeps it.
  const [afterClose, setAfterClose] = useState<(() => void) | null>(null);
  const later = (run: () => void) => setAfterClose(() => run);
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { toggleSidebar, state, isMobile, openMobile } = useSidebar();
  const sidebarShown = isMobile ? openMobile : state === "expanded";
  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";

  const commands: { heading: string; items: Action[] }[] = [
    {
      heading: "Go to",
      items: [
        { id: "home", label: "Home", icon: HouseIcon, run: () => router.push("/") },
      ],
    },
    {
      heading: "Library",
      items: [
        { id: "inbox", label: "Inbox", icon: InboxIcon, run: () => router.push("/inbox") },
        { id: "sources", label: "Sources", icon: LibraryIcon, run: () => router.push("/sources") },
        { id: "notecards", label: "Primitives", icon: NotebookTextIcon, run: () => router.push("/notecards") },
        { id: "essays", label: "Atomic Essays", icon: PenLineIcon, run: () => router.push("/essays") },
        { id: "tags", label: "Tags", icon: TagsIcon, run: () => router.push("/tags") },
      ],
    },
    {
      heading: "Views",
      items: [{ id: "graph", label: "Graph", icon: WaypointsIcon, run: () => router.push("/graph") }],
    },
    {
      heading: "Commands",
      items: [
        { id: "new-note", label: "New capture", icon: SquarePenIcon, keys: appKeys.newNote.keys[0], run: () => later(openCapture) },
        { id: "new-piece", label: "Start an atomic essay", icon: PenLineIcon, run: () => router.push("/pieces/new") },
        { id: "import", label: "Import a vault", icon: FolderInputIcon, run: () => router.push("/import") },
        { id: "export", label: "Export a vault", icon: FolderOutputIcon, run: () => router.push("/export") },
        {
          id: "theme",
          label: nextTheme === "dark" ? "Switch to dark theme" : "Switch to light theme",
          icon: SunMoonIcon,
          keys: appKeys.theme.keys[0],
          run: () => later(() => setTheme(nextTheme)),
        },
        {
          id: "sidebar",
          label: sidebarShown ? "Hide sidebar" : "Show sidebar",
          icon: PanelLeftIcon,
          keys: appKeys.sidebar.keys[0],
          run: () => later(toggleSidebar),
        },
        // The keys panel hangs under the "?" in the top bar, which a phone does not show.
        ...(touchOnly()
          ? []
          : [
              {
                id: "shortcuts",
                label: "Keyboard shortcuts",
                icon: CircleHelpIcon,
                keys: appKeys.shortcuts.keys[0],
                run: () => later(() => openKeysPanel(before)),
              },
            ]),
        { id: "sign-out", label: "Sign out", icon: LogOutIcon, run: () => void leave() },
      ],
    },
  ];

  // The keys, from anywhere in the app.
  const keys = useRef({ toggleSidebar, setTheme, nextTheme, router });
  useEffect(() => {
    keys.current = { toggleSidebar, setTheme, nextTheme, router };
  });
  useEffect(() => {
    opener = () => {
      remember();
      setOpen(true);
    };
    const press = (event: KeyboardEvent) => {
      // Mid-word in another language's input, the keys are the writer's.
      if (event.isComposing || event.keyCode === 229) return;
      const key = event.key.toLowerCase();
      if (withMod(event) && (key === "p" || key === "k")) {
        // Cmd or Ctrl+K on selected words is a link, which the editor has made.
        if (event.defaultPrevented) return;
        event.preventDefault();
        if (!document.activeElement?.closest("[cmdk-root]")) remember();
        setOpen((now) => !now);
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
    return () => {
      opener = null;
      window.removeEventListener("keydown", press);
    };
  }, []);

  // The notes changed last, read each time the menu opens.
  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    recentNotes(createClient(), stop.signal).then((notes) => {
      setRecent(notes);
      // The note changed last is the one Enter opens, as in Todoist.
      if (notes[0] && !chosen.current && !searching.current) setSelected(`note-${notes[0].id}`);
    }, () => {});
    return () => stop.abort();
  }, [open]);

  // The search, once typing rests. Commands are matched at once and never wait for it.
  const query = search.trim();
  useEffect(() => {
    if (!query) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      searchMenu(createClient(), query, stop.signal).then(
        (result) => {
          setFound({ search: query, ...result });
          setFailed(false);
          // The best match is the one Enter opens, as soon as it is there, unless a command has the very name typed.
          const first = result.notes[0] ? `note-${result.notes[0].id}` : result.pieces[0] && `piece-${result.pieces[0].id}`;
          if (first && !chosen.current && !named.current) setSelected(first);
        },
        () => {
          if (!stop.signal.aborted) setFailed(true);
        },
      );
    }, searchAfter);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [query]);

  const choose = (run: () => void) => {
    run();
    setOpen(false);
  };
  const goTo = (href: string) => choose(() => router.push(href));

  // A command whose name is exactly what was typed, such as "tags", is what was asked for: it goes first.
  const exact = commands.flatMap(({ items }) => items).find((item) => query && item.label.toLowerCase() === query.toLowerCase());
  const matching = commands
    .map(({ heading, items }) => ({
      heading,
      items: query ? items.filter((item) => item !== exact && defaultFilter(item.label, query) > 0) : items,
    }))
    .filter(({ items }) => items.length > 0);
  const commandItem = (item: (typeof commands)[number]["items"][number]) => (
    <CommandItem key={item.id} value={item.id} onSelect={() => choose(item.run)}>
      <item.icon aria-hidden="true" strokeWidth={1.5} />
      <span className="truncate">{item.label}</span>
      {item.keys && (
        <CommandShortcut>
          <Keys keys={item.keys} />
        </CommandShortcut>
      )}
    </CommandItem>
  );
  // Results for an earlier search stay until the new ones come, so the list does not jump.
  const notes = query ? (found?.notes ?? []) : recent;
  const pieces = query ? (found?.pieces ?? []) : [];
  const headingOf = (note: FoundNote) => (query ? sectionOf(note) : "Recent");
  // In the order the results came, so the best match, which Enter opens, stays on top.
  const headings = [...new Set([...notes.map(headingOf), ...(pieces.length ? ["Atomic Essays"] : [])])];

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(now) => {
        if (now) return;
        // Each time it opens, it starts empty.
        chosen.current = false;
        named.current = false;
        searching.current = false;
        setSearch("");
        setSelected("");
        setFound(null);
        setFailed(false);
        setAfterClose(null);
        afterClose?.();
      }}
      title="Search and commands"
      description="Find a source, a primitive or an atomic essay, or run a command."
    >
      <Command
        shouldFilter={false}
        vimBindings={false}
        loop
        value={selected}
        onValueChange={setSelected}
        onKeyDown={(event) => {
          if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) chosen.current = true;
        }}
      >
        <CommandInput
          value={search}
          onValueChange={(next) => {
            chosen.current = false;
            searching.current = next.trim() !== "";
            const name = next.trim().toLowerCase();
            const hit = commands.flatMap(({ items }) => items).find((item) => name && item.label.toLowerCase() === name);
            named.current = Boolean(hit);
            if (hit) setSelected(hit.id);
            setSearch(next);
          }}
          placeholder="Search or type a command"
          aria-label="Search sources, primitives and atomic essays, or type a command"
        />
        <CommandList className="max-h-[min(24rem,50dvh)]">
        <CommandEmpty>{query && found?.search === query ? `Nothing found for “${query}”` : null}</CommandEmpty>
        {exact && <CommandGroup heading="Best match">{commandItem(exact)}</CommandGroup>}
        {headings.map((heading) => (
          <CommandGroup key={heading} heading={heading}>
            {notes.filter((note) => headingOf(note) === heading).map((note) => (
              <CommandItem key={note.id} value={`note-${note.id}`} onSelect={() => goTo(`/notes/${note.id}`)}>
                <FileTextIcon aria-hidden="true" strokeWidth={1.5} />
                <span className="truncate">{note.label}</span>
              </CommandItem>
            ))}
            {heading === "Atomic Essays" && pieces.map((piece) => (
              <CommandItem key={piece.id} value={`piece-${piece.id}`} onSelect={() => goTo(`/pieces/${piece.id}`)}>
                <PenLineIcon aria-hidden="true" strokeWidth={1.5} />
                {piece.claim ? (
                  <span className="truncate">{piece.claim}</span>
                ) : (
                  <span className="truncate italic">No claim yet</span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {failed && query && <p className="px-3 py-2 text-sm text-pretty text-muted-foreground">The search didn&apos;t work. Try again.</p>}
        {matching.map(({ heading, items }) => (
          <CommandGroup key={heading} heading={heading}>
            {items.map(commandItem)}
          </CommandGroup>
        ))}
        </CommandList>
        <div aria-hidden="true" className="flex items-center gap-4 border-t px-3 py-2 text-xs text-muted-foreground max-md:hidden">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            Move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            Open
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>esc</Kbd>
            Close
          </span>
        </div>
      </Command>
    </CommandDialog>
  );
}
