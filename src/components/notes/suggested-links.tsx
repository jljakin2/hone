"use client";

import { ChevronRightIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

import { iconName, KindIcon } from "@/components/shell/icons";
import { SuggestedByHone } from "@/components/brand/highlight";
import { Keys } from "@/components/command-menu/keys";
import { ReadView } from "@/components/editor/formatted";
import { usePanel } from "@/components/shell/side-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { dismissLink, undoDismissLink, type LinkResult } from "@/lib/notes/actions";
import type { Thing } from "@/lib/notes/kinds";
import type { StoneNote } from "@/lib/notes/stones";
import type { Ask, SuggestedLink, SuggestedLinks as Found } from "@/lib/notes/suggested-links";
import { cn } from "@/lib/utils";

const shownAtOnce = 3;

// Kept suggestions wait behind their heading. Opened or folded away on one note, they stay so on the next.
let folded = true;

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

function askOnce(noteId: string): Promise<Found | null> {
  const going = asks.get(noteId) ?? find(noteId, "now").finally(() => asks.delete(noteId));
  asks.set(noteId, going);
  return going;
}

// What is kept for a note about to be opened, read before it is.
const ahead = new Map<string, { kept: Promise<Found | null>; at: number }>();
/** Older than this it is read again: the note may have been linked or changed since. */
const aheadFor = 30_000;
const isFresh = (one: { at: number } | undefined) => one !== undefined && Date.now() - one.at < aheadFor;

/** Reads what is kept for a note before it is opened: at once, or `after` a change to it is saved. */
export function readAhead(noteId: string, after?: Promise<unknown>) {
  if (!after && isFresh(ahead.get(noteId))) return;
  const read = () => find(noteId, "kept");
  ahead.set(noteId, { kept: after ? after.then(read) : read(), at: Date.now() });
}

async function takeKept(noteId: string): Promise<Found | null> {
  const read = ahead.get(noteId);
  ahead.delete(noteId);
  return (read && isFresh(read) && (await read.kept)) || find(noteId, "kept");
}

/** What the keys of the page round the suggestions do to them. Each says whether there was one to do it to. */
export type SuggestionKeys = {
  /** Asks for them, or opens those already kept. */
  ask: () => void;
  /** Adds the one at this place, from 0. With `stay`, the writer is not done with this note. */
  add: (at: number, stay: boolean) => boolean;
  /** Dismisses the first. */
  dismiss: () => boolean;
  /** Offers one again that was added or dismissed, once that has been taken back. */
  bringBack: (note: SuggestedLink, at: number) => void;
};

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
 * each shown as itself. Opening a note folds those already kept for it behind
 * their heading; otherwise they wait to be asked for, so nothing is sent by
 * looking around.
 * The writer adds or dismisses each; Hone links nothing, and says only what
 * the two notes share (decision 0063).
 */
export function SuggestedLinks({
  noteId,
  thing,
  linked,
  asked = false,
  waits = false,
  inPage = false,
  onAdd,
  keys,
}: {
  noteId: string;
  thing: Thing;
  /** What the writer sees as linked, which is never offered. */
  linked: StoneNote[];
  /** The way the writer came here asks for them, so they need no press. */
  asked?: boolean;
  /** Nothing is read or shown, not even what is kept, until it is asked for (0060). */
  waits?: boolean;
  /** Under a note's words, not in the details. */
  inPage?: boolean;
  /** Links the note, and says whether it was saved. */
  onAdd: (note: SuggestedLink, at: number, stay: boolean) => Promise<boolean>;
  /** Where the page has keys for them, which are shown beside what they do. */
  keys?: {
    ref: React.Ref<SuggestionKeys>;
    /** How long the note has to be looked at before a model is asked about it, in milliseconds. */
    rest: number;
    /** One was dismissed. The page takes it back, with whatever else was done there. */
    onDismiss: (note: SuggestedLink, at: number, saved: Promise<boolean>) => void;
  };
}) {
  // "looking" until what is kept is known, "quiet" with nothing asked, and the rest is how an ask is going.
  const [state, setState] = useState<"looking" | "quiet" | "searching" | "answered" | "spent" | "failed">(
    asked && !keys ? "searching" : waits && !asked ? "quiet" : "looking",
  );
  const rest = keys?.rest ?? 0;
  const [open, setOpen] = useState(() => asked || !folded);
  // The ones on offer, the rest waiting behind them.
  const [found, setFound] = useState<SuggestedLink[]>([]);
  // Whether the writer has added or dismissed one here, so an empty list is the end of them.
  const [acted, setActed] = useState(false);
  const [dismissed, setDismissed] = useState<{ note: SuggestedLink; at: number }>();
  const [error, setError] = useState<string>();
  // The switch may be turned on or off over the note.
  const [wasAsked, setWasAsked] = useState(asked);
  if (wasAsked !== asked) {
    setWasAsked(asked);
    if (asked) setOpen(true);
  }
  // Asked for and not yet answered. Going out of view and back does not ask again after that.
  const toAsk = useRef(asked);
  // Whether what is kept may be read: at once, or from the first ask on.
  const reads = useRef(!waits);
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

    const rested = rest ? new Promise((done) => setTimeout(done, rest)) : null;
    const kept = await takeKept(noteId);
    if (latest.current !== mine) return;
    const picks = undecided(kept?.notes ?? []);
    if (picks.length || (kept?.picked && !stoodIn.current)) setFound(picks);
    if (picks.length || !toAsk.current) {
      toAsk.current = false;
      setActed(false);
      setState("quiet");
      return;
    }

    // Passed by before then, it is not asked about.
    await rested;
    if (latest.current !== mine) return;
    setState("searching");
    const answer = await askOnce(noteId);
    if (latest.current !== mine) return;
    toAsk.current = false;
    stoodIn.current = answer?.picked === false;
    const notes = undecided(answer?.notes ?? []);
    setFound(notes);
    // Finding none is an answer. Only where a model should have answered and did not is it not known that there are none.
    setState(notes.length ? "answered" : !answer || answer.failed ? "failed" : answer.spent ? "spent" : "answered");
  }, [noteId, rest]);

  useEffect(() => {
    toAsk.current = asked;
    if (asked) reads.current = true;
  }, [asked]);

  // Afresh each time they come into view, as on coming back to this page: one may have been changed or deleted since.
  useEffect(() => {
    if (!inView || !reads.current) return;
    void load();
    return () => {
      latest.current += 1;
    };
  }, [inView, load, asked]);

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

  function askFor(pressed: boolean) {
    toAsk.current = true;
    reads.current = true;
    setOpen(true);
    setState("searching");
    // A key leaves the cursor where it was.
    if (pressed) focusAt.current = 0;
    void load();
  }

  function decide(note: SuggestedLink, at: number, pressed: boolean) {
    decided.current.add(note.id);
    // A key leaves the cursor where it was.
    if (pressed) focusAt.current = at;
    setActed(true);
    setError(undefined);
    setFound(takeOut(offered, note.id));
  }

  function bringBack(note: SuggestedLink, at: number) {
    decided.current.delete(note.id);
    setFound((now) => putBack(now, note, at));
  }

  async function add(note: SuggestedLink, at: number, stay: boolean, pressed = true) {
    setDismissed(undefined);
    decide(note, at, pressed);
    if (await onAdd(note, at, stay)) decided.current.delete(note.id);
    else bringBack(note, at);
  }

  const send = (action: Promise<LinkResult>) => action.catch((): LinkResult => ({ error: "That didn't save. Try again." }));

  async function dismiss(note: SuggestedLink, at: number, pressed = true) {
    if (!keys) setDismissed({ note, at });
    decide(note, at, pressed);
    const saving = send(dismissLink(noteId, note.id));
    keys?.onDismiss(note, at, saving.then((result) => !result.error));
    const result = await saving;
    if (!result.error) return;
    // Where the page was told, it says so.
    if (!keys) setError(result.error);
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

  useImperativeHandle(keys?.ref, () => ({
    ask() {
      if (shown.length) setOpen(true);
      else if (state !== "searching") askFor(false);
    },
    add(at, stay) {
      if (!open || !shown[at]) return false;
      void add(shown[at], at, stay, false);
      return true;
    },
    dismiss() {
      if (!open || !shown[0]) return false;
      void dismiss(shown[0], 0, false);
      return true;
    },
    bringBack,
  }));

  const Heading = inPage ? "h2" : "h4";
  const askButton = (
    <Button variant="outline" size="sm" aria-keyshortcuts={keys && "S"} onClick={() => askFor(true)} className="max-md:h-11">
      Suggest links
      {keys && <Kbd aria-hidden="true">S</Kbd>}
    </Button>
  );
  if (state === "looking" && !shown.length && !acted && !dismissed && !error) return null;

  return (
    <div ref={root} tabIndex={-1} className="flex basis-full flex-col gap-1 pt-1 outline-none">
      {!shown.length && (
        <Heading className="flex h-7 items-center text-ui font-medium max-md:h-11">
          <SuggestedByHone />
        </Heading>
      )}
      {shown.length > 0 ? (
        <Collapsible
          open={open}
          onOpenChange={(next) => {
            folded = !next;
            setOpen(next);
          }}
        >
          <Heading className="flex text-balance">
            <CollapsibleTrigger render={<Button variant="link" size="sm" className="group/fold -ms-2.5 max-md:h-11" />}>
              {/* First, so it stays where it is as the arrow comes and goes. */}
              <KindIcon name="link" className="me-step-2" />
              <SuggestedByHone />
              <ChevronRightIcon
                data-icon="inline-end"
                aria-hidden="true"
                className="ms-step-1 transition-transform group-aria-expanded/fold:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
              />
            </CollapsibleTrigger>
          </Heading>
          <CollapsibleContent>
            <ul aria-label="Suggested links" className="-mx-2 flex flex-col">
              {shown.map((note, at) => (
                <Suggestion
                  key={note.id}
                  note={note}
                  addKey={keys && `${at + 1}`}
                  dismissKey={keys && at === 0 ? "X" : undefined}
                  onAdd={(stay) => void add(note, at, stay)}
                  onDismiss={() => void dismiss(note, at)}
                />
              ))}
            </ul>
            {keys && (
              <p className="pt-step-2 text-caption text-pretty text-muted-foreground pointer-coarse:hidden">
                <Keys keys="Shift-1" joined /> adds it and stays here. <Kbd>X</Kbd> dismisses the first.
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>
      ) : state === "failed" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-pretty text-muted-foreground">
            Suggestions didn&apos;t load.
          </p>
          <Button variant="outline" size="sm" onClick={() => askFor(true)} className="max-md:h-11">
            Try again
          </Button>
        </div>
      ) : state === "quiet" && !acted ? (
        <div>{askButton}</div>
      ) : (
        <p role="status" className="text-sm text-pretty text-muted-foreground">
          {state === "searching"
            ? "Searching…"
            : state === "spent"
              ? "Today’s suggestions are used up. More tomorrow."
              : acted
                ? "No more suggestions."
                : `Found no notes to suggest for this ${thing}.`}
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

/** One note on offer: its title, how it starts and what it shares with the open note. A press opens its words in place. */
function Suggestion({
  note,
  addKey,
  dismissKey,
  onAdd,
  onDismiss,
}: {
  note: SuggestedLink;
  /** The key that adds it, and the one that dismisses it, where the page has them. */
  addKey?: string;
  dismissKey?: string;
  /** `stay` when Shift was held. */
  onAdd: (stay: boolean) => void;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex items-start gap-1">
          <CollapsibleTrigger render={<Button data-suggestion="" variant="option" size="option" className="min-w-0 flex-1 shrink" />}>
            <span className="flex min-w-0 flex-1 flex-col gap-step-1">
              <span className="flex items-start gap-step-2">
                <KindIcon name={iconName(note.thing)} className="mt-0.5" />
                <span className={cn("min-w-0 text-sm wrap-anywhere", !open && "line-clamp-2")}>{note.title}</span>
              </span>
              {!open && note.opening && (
                <span className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">{note.opening}</span>
              )}
              {note.shares && note.shares.length > 0 && (
                <span className={cn("text-xs wrap-anywhere text-muted-foreground", !open && "line-clamp-2")}>{note.shares.join(" · ")}</span>
              )}
            </span>
          </CollapsibleTrigger>
          <div className="flex shrink-0 items-center gap-1 pt-1 max-md:pt-0">
            <Button
              variant="outline"
              size="sm"
              aria-label={`Add ${note.title}`}
              aria-keyshortcuts={addKey}
              onClick={(event) => onAdd(event.shiftKey)}
              className="max-md:h-11"
            >
              Add
              {addKey && <Kbd aria-hidden="true">{addKey}</Kbd>}
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="muted"
                    size="icon-sm"
                    aria-label={`Dismiss ${note.title}`}
                    aria-keyshortcuts={dismissKey}
                    onClick={onDismiss}
                    className="max-md:size-11"
                  />
                }
              >
                <XIcon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent>
                Dismiss
                {dismissKey && <Kbd aria-hidden="true">{dismissKey}</Kbd>}
              </TooltipContent>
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
