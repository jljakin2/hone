"use client";

import { ChevronRightIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { ReadView } from "@/components/editor/formatted";
import { usePanel } from "@/components/shell/side-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dismissLink, undoDismissLink, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";
import type { Ask, SuggestedLink, SuggestedLinks as Found } from "@/lib/notes/suggested-links";
import { cn } from "@/lib/utils";

const shownAtOnce = 3;

// Folded away on one note, it stays so on the next.
let folded = false;

async function find(noteId: string, ask: Ask): Promise<Found | null> {
  const response = await fetch("/suggested-links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ note: noteId, ask }),
    // The server answers an ask within about 20 seconds, whatever the model does.
    signal: AbortSignal.timeout(ask === "now" ? 30_000 : 10_000),
  }).catch(() => null);
  return response?.ok ? ((await response.json().catch(() => null)) as Found | null) : null;
}

// Asks still on their way. Leaving a note and coming back waits for the same one, which is paid for once.
const asks = new Map<string, Promise<Found | null>>();

// Notes the model gave no answer for, and when: asked about again soon after, it is not waited for.
const unanswered = new Map<string, number>();
const restFor = 10 * 60_000;
const resting = (noteId: string) => Date.now() - (unanswered.get(noteId) ?? 0) < restFor;

function askOnce(noteId: string): Promise<Found | null> {
  const going =
    asks.get(noteId) ??
    find(noteId, resting(noteId) ? "never" : "now")
      .then((found) => {
        if (!found?.picked && !resting(noteId)) unanswered.set(noteId, Date.now());
        return found;
      })
      .finally(() => asks.delete(noteId));
  asks.set(noteId, going);
  return going;
}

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
 * each shown as itself. Opening a note shows only those already kept for it;
 * otherwise they wait to be asked for, so nothing is sent by looking around.
 * The writer adds or dismisses each; Hone links nothing, and says nothing
 * about why a note is here (decision 0056).
 */
export function SuggestedLinks({
  noteId,
  thing,
  linked,
  asked = false,
  inPage = false,
  onAdd,
}: {
  noteId: string;
  thing: Thing;
  /** What the writer sees as linked, which is never offered. */
  linked: StoneNote[];
  /** The way the writer came here asks for them, so they need no press. */
  asked?: boolean;
  /** Under a note's words, not in the details. */
  inPage?: boolean;
  /** Links the note, and says whether it was saved. */
  onAdd: (note: SuggestedLink) => Promise<boolean>;
}) {
  // "looking" until what is kept is known, "quiet" with nothing asked, and the rest is how an ask is going.
  const [state, setState] = useState<"looking" | "quiet" | "searching" | "answered" | "failed">(asked ? "searching" : "looking");
  const [open, setOpen] = useState(() => asked || !folded);
  // The ones on offer, the rest waiting behind them.
  const [found, setFound] = useState<SuggestedLink[]>([]);
  // Whether the writer has added or dismissed one here, so an empty list is the end of them.
  const [acted, setActed] = useState(false);
  const [dismissed, setDismissed] = useState<{ note: SuggestedLink; at: number }>();
  const [error, setError] = useState<string>();
  // Asked for and not yet answered. Going out of view and back does not ask again after that.
  const toAsk = useRef(asked);
  // Whether those on offer are not the model's, so are not among the kept.
  const stoodIn = useRef(false);
  // Which search is the latest: an earlier one still on its way is not listened to.
  const latest = useRef(0);
  // Dismissed, or being added: a search already on its way must not bring them back.
  const decided = useRef(new Set<string>());
  const focusAt = useRef<number>(undefined);
  const root = useRef<HTMLDivElement>(null);

  const panelOpen = usePanel() !== null;
  const inView = inPage || panelOpen;
  const offered = found.filter((note) => !linked.some((one) => one.id === note.id));
  const shown = offered.slice(0, shownAtOnce);

  /** Shows what is kept. Only with none kept, and only when they were asked for, does it ask. */
  const load = useCallback(async () => {
    const mine = ++latest.current;
    const undecided = (notes: SuggestedLink[]) => notes.filter((note) => !decided.current.has(note.id));

    const kept = await find(noteId, "kept");
    if (latest.current !== mine) return;
    const picks = undecided(kept?.notes ?? []);
    if (picks.length || (kept?.picked && !stoodIn.current)) setFound(picks);
    if (picks.length || !toAsk.current) {
      toAsk.current = false;
      setActed(false);
      setState("quiet");
      return;
    }

    const answer = await askOnce(noteId);
    if (latest.current !== mine) return;
    toAsk.current = false;
    stoodIn.current = answer?.picked === false;
    setFound(undecided(answer?.notes ?? []));
    setState(answer ? "answered" : "failed");
  }, [noteId]);

  // Afresh each time they come into view, as on coming back to this page: one may have been changed or deleted since.
  useEffect(() => {
    if (!inView) return;
    void load();
    return () => {
      latest.current += 1;
    };
  }, [inView, load]);

  // The button that was pressed is gone, so the cursor goes to the row in its place, or to what is said
  // instead, unless the writer has gone on to something else.
  useEffect(() => {
    if (focusAt.current === undefined || !root.current) return;
    const rows = root.current.querySelectorAll<HTMLElement>("[data-suggestion]");
    const next = rows[Math.min(focusAt.current, rows.length - 1)] ?? root.current;
    // While they are searched for it waits on what is said, then goes to the first of them.
    if (state !== "searching") focusAt.current = undefined;
    const active = document.activeElement;
    if (!active || active.contains(root.current) || root.current.contains(active)) next.focus({ preventScroll: true });
  }, [found, state]);

  function askFor() {
    toAsk.current = true;
    setOpen(true);
    setState("searching");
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
  const askButton = (
    <Button variant="muted" size="sm" onClick={askFor} className="max-md:h-11">
      Suggest links
    </Button>
  );
  if (!shown.length && !acted && !dismissed && !error) {
    if (state === "looking") return null;
    if (state === "quiet") return askButton;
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
          <Button variant="outline" size="sm" onClick={askFor} className="max-md:h-11">
            Try again
          </Button>
        </div>
      ) : state === "quiet" && !acted ? (
        <div>{askButton}</div>
      ) : (
        <p role="status" className="text-sm text-pretty text-muted-foreground">
          {state === "searching" ? "Searching…" : acted ? "No more suggestions." : `No suggestions for this ${thing}.`}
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
