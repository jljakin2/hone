"use client";

import { ChevronRightIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { ReadView } from "@/components/editor/formatted";
import { usePanel } from "@/components/shell/side-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dismissLink, suggestLinks, undoDismissLink, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";
import type { SuggestedLink } from "@/lib/notes/suggested-links";
import { cn } from "@/lib/utils";

const shownAtOnce = 3;

// Folded away on one note, it stays so on the next.
let folded = false;

/** Takes one out and puts the first one waiting in its place, so the others stay where they are. */
function takeOut(notes: SuggestedLink[], id: string): SuggestedLink[] {
  const at = notes.findIndex((note) => note.id === id);
  if (at < 0) return notes;
  const next = notes.filter((note) => note.id !== id);
  const [filler] = next.splice(shownAtOnce - 1, 1);
  if (filler) next.splice(at, 0, filler);
  return next;
}

/** `takeOut`, taken back. */
function putBack(notes: SuggestedLink[], note: SuggestedLink, at: number): SuggestedLink[] {
  const next = notes.filter((one) => one.id !== note.id);
  const [filler] = next.length >= shownAtOnce ? next.splice(at, 1) : [];
  next.splice(at, 0, note);
  if (filler) next.splice(shownAtOnce, 0, filler);
  return next;
}

/**
 * Under the links: a few of the writer's own notes this one might link to,
 * each shown as itself. On a note with no links they wait to be asked for.
 * The writer adds or dismisses each; Hone links nothing, and says nothing
 * about why a note is here (decision 0056).
 */
export function SuggestedLinks({
  noteId,
  thing,
  linked,
  savedLinks,
  arrived = false,
  inPage = false,
  onAdd,
}: {
  noteId: string;
  thing: Thing;
  /** What the writer sees as linked, which is never offered. */
  linked: StoneNote[];
  /** How many links the server has. Each new one can bring notes two links away. */
  savedLinks: number;
  /** Opened from "Not linked yet", which is asking for them. */
  arrived?: boolean;
  /** Under a note's words, not in the details. */
  inPage?: boolean;
  /** Links the note, and says whether it was saved. */
  onAdd: (note: SuggestedLink) => Promise<boolean>;
}) {
  const [asked, setAsked] = useState(arrived);
  const [state, setState] = useState<"ready" | "failed">();
  const [open, setOpen] = useState(() => arrived || !folded);
  // The ones on offer, the rest waiting behind them.
  const [found, setFound] = useState<SuggestedLink[]>([]);
  // Whether the writer has added or dismissed one here, so an empty list is the end of them.
  const [acted, setActed] = useState(false);
  const [dismissed, setDismissed] = useState<{ note: SuggestedLink; at: number }>();
  const [error, setError] = useState<string>();
  // Which search is the latest, and whether it is still on its way.
  const search = useRef({ latest: 0, loading: false });
  // Dismissed, or being added: a search already on its way must not bring them back.
  const decided = useRef(new Set<string>());
  const focusAt = useRef<number>(undefined);
  const root = useRef<HTMLDivElement>(null);

  const panelOpen = usePanel() !== null;
  const offered = found.filter((note) => !linked.some((one) => one.id === note.id));
  const shown = offered.slice(0, shownAtOnce);
  const wanted = (inPage || panelOpen) && (asked || savedLinks > 0);
  const short = offered.length <= shownAtOnce;

  /** Finds them afresh, or finds more to wait behind the ones on offer, which stay as they are. */
  const load = useCallback(
    async (more = false) => {
      if (search.current.loading) return;
      const mine = search.current.latest + 1;
      search.current = { latest: mine, loading: true };
      const notes = await suggestLinks(noteId).catch(() => null);
      if (search.current.latest !== mine) return;
      search.current.loading = false;
      setState(notes ? "ready" : "failed");
      if (!notes) return;
      const open = notes.filter((note) => !decided.current.has(note.id));
      setFound((had) => (more ? [...had, ...open.filter((note) => !had.some((one) => one.id === note.id))] : open));
    },
    [noteId],
  );

  // Afresh each time they come into view, as on coming back to this page: one may have been changed or deleted since.
  useEffect(() => {
    if (!wanted) return;
    void load();
    return () => {
      search.current = { latest: search.current.latest + 1, loading: false };
    };
  }, [wanted, load]);

  useEffect(() => {
    if (wanted && short) void load(true);
  }, [wanted, short, savedLinks, load]);

  // The button that was pressed is gone, so the cursor goes to the row in its place, or to what is said
  // instead, unless the writer has gone on to something else.
  useEffect(() => {
    if (focusAt.current === undefined || state === undefined || !root.current) return;
    const rows = root.current.querySelectorAll<HTMLElement>("[data-suggestion]");
    const next = rows[Math.min(focusAt.current, rows.length - 1)] ?? root.current;
    focusAt.current = undefined;
    const active = document.activeElement;
    if (!active || active.contains(root.current) || root.current.contains(active)) next.focus({ preventScroll: true });
  }, [found, state]);

  function ask() {
    setAsked(true);
    setOpen(true);
    setState(undefined);
    focusAt.current = 0;
    void load();
  }

  function decide(note: SuggestedLink, at: number) {
    decided.current.add(note.id);
    focusAt.current = at;
    setActed(true);
    setError(undefined);
    setFound(takeOut(offered, note.id));
  }

  function bringBack(note: SuggestedLink, at: number) {
    decided.current.delete(note.id);
    setFound((now) => putBack(now, note, at));
  }

  async function add(note: SuggestedLink, at: number) {
    setDismissed(undefined);
    decide(note, at);
    if (await onAdd(note)) decided.current.delete(note.id);
    else bringBack(note, at);
  }

  const send = (action: Promise<LinkResult>) => action.catch((): LinkResult => ({ error: "That didn't save. Try again." }));

  async function dismiss(note: SuggestedLink, at: number) {
    setDismissed({ note, at });
    decide(note, at);
    const result = await send(dismissLink(noteId, note.id));
    if (!result.error) return;
    setError(result.error);
    setDismissed((last) => (last?.note.id === note.id ? undefined : last));
    bringBack(note, at);
  }

  async function undo({ note, at }: { note: SuggestedLink; at: number }) {
    setDismissed(undefined);
    setError(undefined);
    focusAt.current = at;
    bringBack(note, at);
    const result = await send(undoDismissLink(noteId, note.id));
    if (!result.error) return;
    setError(result.error);
    decided.current.add(note.id);
    setFound((now) => takeOut(now, note.id));
  }

  const Heading = inPage ? "h2" : "h4";

  if (!asked && !acted && !shown.length) {
    // They come by themselves once the note has a link. Until then, or where that failed, they are asked for.
    const toAsk = state === "failed" || (state === undefined && savedLinks === 0);
    return toAsk ? (
      <Button variant="muted" size="sm" onClick={ask} className="max-md:h-11">
        Suggest links
      </Button>
    ) : null;
  }

  return (
    <div ref={root} tabIndex={-1} className="flex basis-full flex-col gap-1 pt-1 outline-none">
      {shown.length > 0 ? (
        <Collapsible
          open={open}
          onOpenChange={(next) => {
            folded = !next;
            setOpen(next);
          }}
        >
          <Heading className="flex text-balance">
            <CollapsibleTrigger render={<Button variant="link" size="sm" className="group/fold -ms-1.5 max-md:h-11" />}>
              <ChevronRightIcon
                data-icon="inline-start"
                aria-hidden="true"
                className="transition-transform group-aria-expanded/fold:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
              />
              Suggested by Hone
            </CollapsibleTrigger>
          </Heading>
          <CollapsibleContent>
            <ul aria-label="Suggested links" className="-mx-2 flex flex-col">
              {shown.map((note, at) => (
                <Suggestion key={note.id} note={note} onAdd={() => void add(note, at)} onDismiss={() => void dismiss(note, at)} />
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : state === "failed" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-pretty text-muted-foreground">
            Suggestions didn&apos;t load.
          </p>
          <Button variant="outline" size="sm" onClick={ask} className="max-md:h-11">
            Try again
          </Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-pretty text-muted-foreground">
          {state === undefined ? "Searching…" : acted ? "No more suggestions." : `No suggestions for this ${thing}.`}
        </p>
      )}
      {dismissed && (
        <div className="flex items-center text-sm text-muted-foreground">
          <p role="status" className="text-pretty">
            Dismissed.
          </p>
          <Button
            variant="link"
            size="sm"
            aria-label={`Undo dismissing ${dismissed.note.title}`}
            onClick={() => void undo(dismissed)}
            className="max-md:h-11"
          >
            Undo
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-pretty text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** One note on offer: its title and how it starts, as the linked list shows one. A press opens its words in place. */
function Suggestion({ note, onAdd, onDismiss }: { note: SuggestedLink; onAdd: () => void; onDismiss: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex items-start gap-1">
          <CollapsibleTrigger render={<Button data-suggestion="" variant="option" size="option" className="min-w-0 flex-1 shrink" />}>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={cn("text-sm wrap-anywhere", !open && "line-clamp-2")}>{note.title}</span>
              {!open && note.opening && (
                <span className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{note.opening}</span>
              )}
            </span>
          </CollapsibleTrigger>
          <div className="flex shrink-0 items-center gap-1 pt-1 max-md:pt-0">
            <Button variant="outline" size="sm" aria-label={`Add ${note.title}`} onClick={onAdd} className="max-md:h-11">
              Add
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="muted" size="icon-sm" aria-label={`Dismiss ${note.title}`} onClick={onDismiss} className="max-md:size-11" />
                }
              >
                <XIcon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent>Dismiss</TooltipContent>
            </Tooltip>
          </div>
        </div>
        <CollapsibleContent className="flex flex-col items-start gap-1 px-2 pb-3">
          {note.words && (
            <div
              role="region"
              aria-label={note.title}
              tabIndex={0}
              className="max-h-80 w-full overflow-y-auto overscroll-contain rounded-md text-sm leading-relaxed outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ReadView text={note.cut ? `${note.words}…` : note.words} />
            </div>
          )}
          <Link href={`/notes/${note.id}`} className={cn(buttonVariants({ variant: "link", size: "sm" }), "-ms-2.5 max-md:h-11")}>
            Open {note.thing}
          </Link>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
