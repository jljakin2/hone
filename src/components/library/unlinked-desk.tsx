"use client";

import { ArrowDownIcon, ArrowUpIcon, UnlinkIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { unlinkedKeys } from "@/components/command-menu/app-keys";
import { ReadView } from "@/components/editor/formatted";
import { isEditable } from "@/components/inbox/editable";
import { setLeftHere } from "@/components/library/left-unlinked";
import type { PickedTag } from "@/components/library/tag-dialog";
import { type NoteRow, NoteRows } from "@/components/library/note-rows";
import { deskClass, emptyPaneClass, listPaneClass } from "@/components/library/unlinked-frame";
import { aged, arrived, type Doing, listedRows, type Made, onwards, opened, shownNote, stepFrom, type Unlinked } from "@/components/library/unlinked-list";
import { KeepOrder, keptOrder } from "@/components/notes/step-through";
import { readAhead, SuggestedLinks, type SuggestionKeys } from "@/components/notes/suggested-links";
import { showStatus, type Status } from "@/components/shell/bar-status";
import { setGone } from "@/components/shell/count";
import { EmptyAction, ListEmpty } from "@/components/shell/list-empty";
import { Mark } from "@/components/shell/mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { leaveUnlinked, linkNotes, putBackUnlinked, undoDismissLink, unlinkNotes, type LinkResult } from "@/lib/notes/actions";
import { fromNotLinked, notLinked } from "@/lib/notes/note-input";
import type { SuggestedLink } from "@/lib/notes/suggested-links";

// From here up the note is beside its list. Below it, a row opens the note's own page. `deskClass` says the same in CSS.
const wideQuery = "(min-width: 64rem)";
/** How long a note is looked at before the model is asked about it. */
const restFor = 600;
/** A press this soon after a note is shown was meant for the one before it. */
const tooSoon = 400;
/** How long the bar says what was just done. Z takes it back after that too. */
const saidFor = 6000;
/** A list read before a change was saved can come this long after it. */
const freshFor = 5000;

const atKey = "hone:not-linked-at";

function subscribeWide(listener: () => void) {
  const media = window.matchMedia(wideQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

/** Where the writer was on this page when they left it in this tab. */
function keptAt(): string | null {
  try {
    return window.sessionStorage.getItem(atKey);
  } catch {
    return null;
  }
}

const nothing = () => () => {};

/** Something done here, for Z to take back. */
type Done =
  | { did: "link" | "dismiss"; note: string; other: SuggestedLink; at: number }
  | { did: "leave"; note: string };

const unsaved = "That didn't save. Try again.";

const answer = (action: Promise<LinkResult>) => action.catch((): LinkResult => ({ error: unsaved }));

const failed = (message: string) => showStatus({ message, tone: "error" });

/**
 * "Not linked yet" (decision 0058). On a computer the list is on the left and
 * the note picked in it, with its suggestions, on the right, and all of it is
 * worked by keys: linking a note takes it off the list and shows the next.
 * Every change shows at once and is saved behind it. In a narrower window and
 * on a phone it is the list alone, and a row opens the note's own page.
 */
export function UnlinkedDesk({
  rows: sent,
  now,
  tags,
  essays,
  none,
}: {
  rows: NoteRow[];
  now: number;
  tags: PickedTag[];
  essays: { id: string; claim: string }[];
  /** Said in place of the list when the writer has no primitives at all. */
  none: React.ReactNode;
}) {
  const router = useRouter();
  const [list, setList] = useState<Unlinked>(() => opened(sent));
  if (list.sent !== sent) setList(arrived(list, sent));

  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(wideQuery).matches, () => false);
  const lastAt = useSyncExternalStore(nothing, keptAt, () => null);
  const lastOrder = useSyncExternalStore(nothing, keptOrder, () => null);
  const shown = wide ? shownNote(list, { at: lastAt, order: lastOrder?.split(" ") ?? [] }) : null;
  const row = shown ? list.rows.get(shown) : undefined;
  const next = shown ? stepFrom(list, shown, 1) : undefined;
  const previous = shown ? stepFrom(list, shown, -1) : undefined;

  // What has been linked to it here, and stayed on.
  const partners = list.made.flatMap((one) => (one.note === shown ? [one.other] : one.other === shown ? [one.note] : []));

  const done = useRef<Done[]>([]);
  const suggestions = useRef<SuggestionKeys>(null);
  const desk = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const shownAt = useRef(0);
  // The cursor goes with the writer to the note's row, unless they have only just arrived.
  const follow = useRef(false);
  const changed = useRef(false);
  const undoRef = useRef<(what?: Done) => void>(() => undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const listed = listedRows(list, shown).join(" ");
  const sections = useMemo(
    () => [{ id: notLinked.from, items: listed ? listed.split(" ").flatMap((id) => list.rows.get(id) ?? []) : [] }],
    [listed, list.rows],
  );

  // The bar's numbers follow what is done here. A deleted row keeps its place and is counted by the rows themselves.
  const gone = sent.length - sections[0].items.length;
  // Any the server no longer sends it has counted as left already.
  const leftHere = sent.filter((one) => list.left.has(one.id)).length;
  useEffect(() => {
    setGone(gone, "page");
    setLeftHere(leftHere);
  }, [gone, leftHere]);
  useEffect(
    () => () => {
      setGone(0, "page");
      setLeftHere(0);
      clearTimeout(timer.current);
      showStatus(null);
      // The pages this browser has kept were read before these links were made.
      if (changed.current) router.refresh();
      // Any of it may be changed again on another page, so what is read after this is right about all of it.
      setList((now) => aged(now));
      changed.current = false;
    },
    [router],
  );

  useEffect(() => {
    if (!shown) return;
    shownAt.current = Date.now();
    try {
      window.sessionStorage.setItem(atKey, shown);
    } catch {
      // Private browsing: coming back starts from the top.
    }
    const link = desk.current?.querySelector<HTMLElement>(`[data-row="${shown}"] a[data-row-link]`);
    if (follow.current) link?.focus({ preventScroll: true });
    link?.closest("[data-row]")?.scrollIntoView({ block: "nearest" });
  }, [shown]);

  useEffect(() => {
    if (!next) return;
    const leaving = new AbortController();
    readAhead(next);
    void fetchWords(next, leaving.signal);
    return () => leaving.abort();
  }, [next]);

  const settled = () => Date.now() - shownAt.current >= tooSoon;

  /** Says what was just done, with Undo for that and nothing after it. */
  function say(message: string, what: Done) {
    clearTimeout(timer.current);
    const status: Status = { message, undo: () => undoRef.current(what), keys: wide ? unlinkedKeys.undo.keys[0] : undefined };
    showStatus(status);
    timer.current = setTimeout(() => showStatus((now) => (now === status ? null : now)), saidFor);
  }

  function goTo(id: string | undefined) {
    if (!id) return;
    follow.current = true;
    setList((now) => ({ ...now, at: id }));
  }

  /** Notes that this was done. `mine` says whether it is there to be taken back once the server has answered. */
  function note(what: Done, message: string, mine: Promise<boolean>) {
    changed.current = true;
    follow.current = true;
    done.current.push(what);
    say(message, what);
    void mine.then((ok) => {
      if (!ok) done.current = done.current.filter((one) => one !== what);
    });
  }

  const age = (doing: Doing) => setTimeout(() => setList((now) => aged(now, doing)), freshFor);

  function link(id: string, other: SuggestedLink, at: number, stay: boolean): Promise<boolean> {
    const made: Made = { note: id, other: other.id, fresh: true };
    setList((now) => {
      const after = { ...now, made: [...now.made, made] };
      return { ...after, at: stay ? id : onwards(after, id) };
    });
    const saving = linkNotes(id, other.id, true).catch((): Awaited<ReturnType<typeof linkNotes>> => ({ error: unsaved }));
    const saved = saving.then(({ error, already }) => {
      if (error) {
        setList((now) => ({ ...now, made: now.made.filter((one) => one !== made) }));
        failed(error);
      } else {
        age(made);
        // Linked in another tab, so it is not this page's to take back.
        if (already) showStatus({ message: `Already linked to “${other.title}”.` });
      }
      return !error;
    });
    note({ did: "link", note: id, other, at }, `Linked to “${other.title}”.`, saving.then(({ error, already }) => !error && !already));
    return saved;
  }

  function leave(id: string) {
    const leaving: Doing = { fresh: true };
    setList((now) => {
      const after = { ...now, left: new Map(now.left).set(id, leaving) };
      return { ...after, at: id === shown ? onwards(after, id) : now.at };
    });
    const saved = answer(leaveUnlinked(id, true)).then(({ error }) => {
      if (error) {
        setList((now) => ({ ...now, left: new Map([...now.left].filter(([, one]) => one !== leaving)) }));
        failed(error);
      } else age(leaving);
      return !error;
    });
    note({ did: "leave", note: id }, "Left unlinked.", saved);
  }

  /** Takes back one thing done here, or the last of them, on whichever note that was, and shows that note. */
  function undo(what = done.current.at(-1)) {
    if (!what || !done.current.includes(what)) return;
    done.current = done.current.filter((one) => one !== what);
    clearTimeout(timer.current);
    showStatus(null);
    const { note: id } = what;
    const returning: Doing = { fresh: true };
    let saving: Promise<LinkResult>;
    if (what.did === "leave") {
      saving = answer(putBackUnlinked(id, true));
      setList((now) => {
        const left = new Map(now.left);
        left.delete(id);
        return { ...now, left, back: new Map(now.back).set(id, returning), at: id };
      });
    } else {
      const { other } = what;
      if (what.did === "link") {
        saving = answer(unlinkNotes(id, other.id, true));
        setList((now) => {
          const back = new Map(now.back).set(id, returning);
          // The other one was on the list too if it has a row here.
          if (now.rows.has(other.id)) back.set(other.id, returning);
          return { ...now, made: now.made.filter((one) => one.note !== id || one.other !== other.id), back, at: id };
        });
      } else {
        saving = answer(undoDismissLink(id, other.id));
        setList((now) => ({ ...now, at: id }));
      }
      if (id === shown) suggestions.current?.bringBack(other, what.at);
    }
    // Its suggestions are read once this is saved, so what was taken back is among them.
    readAhead(id, saving);
    follow.current = true;
    void saving.then(({ error }) => {
      if (error) {
        // It stands, so it is there to take back again, and the list is read as it is.
        failed(error);
        done.current.push(what);
        setList((now) => ({ ...now, back: new Map([...now.back].filter(([, one]) => one !== returning)) }));
      } else age(returning);
      if (error || what.did !== "dismiss") router.refresh();
    });
  }

  function press(event: KeyboardEvent) {
    if (!wide || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return;
    const target = event.target instanceof HTMLElement ? event.target : document.body;
    if (isEditable(target) || isEditable(document.activeElement)) return;
    // A menu or a dialog over the page has the keys. Next keeps pages the writer has left in the document, hidden, and theirs do not count.
    const over = document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');
    if ([...over].some((one) => one.checkVisibility())) return;

    const key = event.key.toLowerCase();
    const mod = event.metaKey || event.ctrlKey;
    if (mod || event.shiftKey) {
      const stays = !mod && /^(Digit|Numpad)[123]$/.test(event.code);
      const undoes = mod && !event.shiftKey && key === "z";
      const readsBack = !mod && key === " ";
      if (!stays && !undoes && !readsBack) return;
    }
    // Inside a control or something that scrolls, the keys that work it are its own.
    const own = target.closest("a:not([data-row-link]), button, [role=region]");
    if (own && ["enter", " ", "arrowup", "arrowdown"].includes(key)) return;

    const digit = /^(?:Digit|Numpad)([123])$/.exec(event.code)?.[1];
    const act: (() => void) | undefined = digit
      ? () => settled() && suggestions.current?.add(Number(digit) - 1, event.shiftKey)
      : {
          j: () => goTo(next),
          arrowdown: () => goTo(next),
          k: () => goTo(previous),
          arrowup: () => goTo(previous),
          x: () => settled() && suggestions.current?.dismiss(),
          l: () => settled() && shown && !partners.length && leave(shown),
          z: () => undo(),
          " ": () => words.current?.scrollBy({ top: words.current.clientHeight * (event.shiftKey ? -0.85 : 0.85) }),
          // On a row, Enter follows its link, which is the same.
          enter: target.closest("[data-row-link]") ? undefined : () => shown && router.push(fromNotLinked(shown)),
        }[key];
    if (!act) return;
    event.preventDefault();
    if (!event.repeat) act();
  }

  const pressRef = useRef(press);
  useEffect(() => {
    pressRef.current = press;
    undoRef.current = undo;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => pressRef.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div ref={desk} className={deskClass}>
      <KeepOrder ids={listed ? listed.split(" ") : []} />
      <div className={listed ? listPaneClass : emptyPaneClass}>
        {listed ? (
          <NoteRows
            label={notLinked.label}
            sections={sections}
            now={now}
            tags={tags}
            essays={essays}
            beside={{
              current: wide ? shown : undefined,
              onOpen: wide ? goTo : undefined,
              onGone: (id, isGone) =>
                setList((now) => {
                  const deleted = new Set(now.deleted);
                  if (isGone) deleted.add(id);
                  else deleted.delete(id);
                  const after = { ...now, deleted };
                  if (!isGone) return { ...after, at: id };
                  return id === shown ? { ...after, at: onwards(after, id) } : after;
                }),
            }}
            extra={(one) =>
              list.made.some((made) => made.note === one.id || made.other === one.id)
                ? []
                : [
                    {
                      id: "leave",
                      label: unlinkedKeys.leave.label,
                      icon: <UnlinkIcon aria-hidden="true" />,
                      keys: wide && one.id === shown ? unlinkedKeys.leave.keys[0] : undefined,
                      takes: true,
                      onSelect: () => leave(one.id),
                    },
                  ]
            }
          />
        ) : (
          (none ?? (
            <ListEmpty action={<EmptyAction href="/notecards">Open Primitives</EmptyAction>}>Every primitive is linked or left unlinked.</ListEmpty>
          ))
        )}
      </div>
      {shown && row && (
        <section
          aria-label={row.title || "Untitled"}
          className="flex min-w-0 flex-1 flex-col max-lg:hidden"
          // The second press of a double click lands on the next note's button.
          onClickCapture={(event) => {
            if (settled()) return;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <div className="flex h-bar shrink-0 items-center gap-step-1 border-b px-step-3">
            <Button variant="muted" size="bar" disabled={!previous} aria-label={unlinkedKeys.previous.label} aria-keyshortcuts="K ArrowUp" onClick={() => goTo(previous)}>
              <ArrowUpIcon aria-hidden="true" />
              <Kbd aria-hidden="true">K</Kbd>
            </Button>
            <Button variant="muted" size="bar" disabled={!next} aria-label={unlinkedKeys.next.label} aria-keyshortcuts="J ArrowDown" onClick={() => goTo(next)}>
              <ArrowDownIcon aria-hidden="true" />
              <Kbd aria-hidden="true">J</Kbd>
            </Button>
            <span className="flex-1" />
            <Button variant="muted" size="bar" disabled={partners.length > 0} aria-keyshortcuts="L" onClick={() => leave(shown)}>
              {unlinkedKeys.leave.label}
              <Kbd aria-hidden="true">L</Kbd>
            </Button>
            <Link href={fromNotLinked(shown)} className={buttonVariants({ variant: "muted", size: "bar" })}>
              Open
              <Kbd aria-hidden="true">↵</Kbd>
            </Link>
          </div>
          <div className="flex min-h-0 flex-1 flex-col 2xl:flex-row">
            <div ref={words} key={shown} role="region" aria-label="The primitive" tabIndex={0} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset">
              <NoteWords row={row} />
            </div>
            <div className="h-2/5 shrink-0 overflow-y-auto overscroll-contain border-t py-step-3 2xl:h-auto 2xl:w-80 2xl:border-s 2xl:border-t-0 min-[100rem]:w-md">
              <div className="mx-auto max-w-165 px-step-5 2xl:px-step-4">
                <SuggestedLinks
                  key={shown}
                  inPage
                  asked
                  noteId={shown}
                  thing="primitive"
                  linked={partners.map((id) => ({ id, title: "" }))}
                  onAdd={(other, at, stay) => link(shown, other, at, stay)}
                  keys={{
                    ref: suggestions,
                    rest: restFor,
                    onDismiss: (other, at, saved) => {
                      note({ did: "dismiss", note: shown, other, at }, "Dismissed.", saved);
                      // Left and come back to before it is saved, the note does not offer it again.
                      readAhead(shown, saved);
                      void saved.then((ok) => {
                        if (!ok) failed(unsaved);
                      });
                    },
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

// The words of the notes gone past, to show at once on the way back.
const readWords = new Map<string, string>();

async function fetchWords(id: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(`/note-words?note=${id}`, { signal }).catch(() => null);
  const found = response?.ok ? ((await response.json().catch(() => null)) as { words: string } | null) : null;
  if (found) readWords.set(id, found.words);
  return found?.words ?? null;
}

/** The note as its own page shows it, to read: its title, what it is, and its words. */
function NoteWords({ row }: { row: NoteRow }) {
  const [words, setWords] = useState<string | null | undefined>(() => readWords.get(row.id));
  const [tries, setTries] = useState(0);

  useEffect(() => {
    const leaving = new AbortController();
    void fetchWords(row.id, leaving.signal).then((found) => {
      if (!leaving.signal.aborted) setWords((now) => found ?? now ?? null);
    });
    return () => leaving.abort();
  }, [row.id, tries]);

  return (
    <article className="mx-auto flex w-full max-w-165 flex-col gap-step-4 px-step-5 py-step-5 min-[100rem]:py-step-7 min-[100rem]:[--reading-size:1.125rem]">
      <header className="flex flex-col gap-step-2">
        <h2 className="text-title text-balance wrap-anywhere">{row.title || "Untitled"}</h2>
        <p className="flex flex-wrap items-center gap-x-step-3 gap-y-step-1 text-ui text-muted-foreground">
          <span className="inline-flex items-center gap-step-1">
            {row.mark && <Mark of={row.mark} />}
            {row.kind}
          </span>
          {row.meta && <span className="wrap-anywhere">{row.meta}</span>}
          {row.tags?.map((tag) => <span key={tag.id}>#{tag.name}</span>)}
        </p>
      </header>
      {words ? (
        <div className="text-reading">
          <ReadView text={words} />
        </div>
      ) : words === "" ? (
        <p className="text-ui text-muted-foreground">No words yet.</p>
      ) : words === null ? (
        <div className="flex flex-wrap items-center gap-step-2">
          <p role="alert" className="text-ui text-pretty text-muted-foreground">
            The words didn&apos;t load.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setWords(undefined);
              setTries((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : (
        <div aria-busy="true" className="min-h-40" />
      )}
    </article>
  );
}
