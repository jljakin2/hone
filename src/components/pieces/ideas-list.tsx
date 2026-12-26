"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useId, useReducer, useRef } from "react";

import { KeptAside } from "@/components/saving/kept-aside";
import { showStatus } from "@/components/shell/bar-status";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { ideaMax } from "@/lib/pieces/piece-input";
import type { Idea } from "@/lib/pieces/queries";
import { useDraft } from "@/lib/use-draft";
import { useKept } from "@/lib/use-kept";

import { holdRemoval, ownRemovals, removalsOf } from "./idea-removals";
import { typingPause } from "./paragraph-editor";
import { ideasStore } from "./piece-store";

// A row of the page's list, as the shell draws one (decision 0045): a thumb's
// height on a phone, the row's on a computer, growing with an idea that wraps.
// Its mark hangs in the margin before the words; the row, not the field, shows
// the pointer and the cursor.
const rowClass =
  "group/row relative flex min-h-touch items-center rounded-md ps-step-5 has-[textarea:focus-visible]:bg-accent pointer-fine:hover:bg-accent/60 pointer-fine:has-[textarea:focus-visible]:bg-accent md:-ms-8 md:-me-step-2 md:min-h-row md:ps-8 md:pe-step-2";

// The mark sits on the first line of the words, whatever their size: it has the field's own padding and line height.
const markClass =
  "absolute start-0 top-0 flex w-step-4 justify-center py-step-3 leading-snug text-muted-foreground md:start-step-2 md:py-step-2";
const markLine = "flex h-lh items-center";

// An idea is one line of the writer's own words, however long.
const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ");

/**
 * The writer's loose ideas, one each, in their order, with a blank row at the
 * end. Enter adds an idea, and emptying one and leaving it takes it out. Alt
 * with an arrow key moves an idea; so do the row's buttons, which come up
 * under the pointer or the cursor, and on a phone its menu. Nothing waits on
 * the server (decision 0017): an idea gets its id here, so it is a real row at
 * once. The list is kept whole on this device at every change and sent behind
 * it, so ideas typed offline or just before leaving are never lost. If the
 * list changed somewhere else meanwhile, that one is shown and this device's
 * waits beside it.
 *
 * An idea taken out leaves the screen at once and the list that is kept and
 * sent still holds it while the bar offers it back (see idea-removals): there
 * is nothing unsent in a removal that waits, and a page closed meanwhile keeps
 * the idea.
 */
export function IdeasList({
  pieceId,
  ideas,
  autoFocus,
  undoFor = 8000,
}: {
  pieceId: string;
  ideas: Idea[];
  autoFocus?: boolean;
  /** How long a removed idea can be taken back, in milliseconds. */
  undoFor?: number;
}) {
  const kept = useKept(ideasStore, pieceId, { ideas }, typingPause);
  // Every idea the essay still has, with those taken out and still offered back.
  const all = kept.value.ideas;
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const out = new Set(removalsOf<Idea>(pieceId).map((one) => one.row.id));
  const rows = all.filter((row) => !out.has(row.id));
  // The idea being typed in the blank row is kept on this device too, until it is added.
  const [draft, setDraft] = useDraft(`idea:${pieceId}`);
  const newRef = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const error = kept.refusal;

  function add() {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    kept.change({ ideas: [...all, { id: crypto.randomUUID(), body }] }, true);
  }

  // The list as it is kept now, for a removal whose time comes after this was drawn, or after the list left the screen.
  const own = useRef({ all, change: kept.change });
  useEffect(() => {
    own.current = { all, change: kept.change };
  });
  /** The kept list without one idea, from whichever list is the newest. */
  const without = (id: string) => {
    const left = { ideas: own.current.all.filter((one) => one.id !== id) };
    own.current.all = left.ideas;
    return left;
  };
  useEffect(
    () =>
      ownRemovals<Idea>(
        pieceId,
        ({ row }) => own.current.change(without(row.id), true),
        // The list has left the screen: the removal goes through the same store on its own, and the bar says so if it is refused.
        ({ row }) => {
          const left = without(row.id);
          ideasStore.keep(pieceId, left);
          void ideasStore
            .save(pieceId, left)
            .then((result) => result.error && result.refused && showStatus({ message: result.error, tone: "error" }));
        },
        // Taken back: the kept list never let it go, so it only has to be shown again.
        redraw,
      ),
    [pieceId],
  );

  /** Takes an idea off the screen and offers it back; `was` is what one emptied to take it out said before. */
  function remove(id: string, was?: string) {
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return;
    const row = { ...rows[index], body: was ?? rows[index].body };
    // It waits with its words, so taking it back brings them too.
    if (row.body !== rows[index].body) kept.change({ ideas: all.map((one) => (one.id === id ? row : one)) }, true);
    newRef.current?.focus();
    holdRemoval({ pieceId, row, index }, undoFor, () => own.current.change(without(id), true));
    redraw();
  }

  function edit(id: string, body: string) {
    kept.change({ ideas: all.map((row) => (row.id === id ? { ...row, body } : row)) });
  }

  function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= rows.length) return;
    const [i, j] = [all.indexOf(rows[index]), all.indexOf(rows[to])];
    const next = [...all];
    [next[i], next[j]] = [next[j], next[i]];
    kept.change({ ideas: next }, true);
  }

  return (
    <section aria-label="Ideas" className="flex flex-col">
      {rows.length > 0 && (
        <ol aria-label="Ideas" className="flex flex-col">
          {rows.map((row, index) => (
            <IdeaRow
              key={row.id}
              idea={row}
              number={index + 1}
              first={index === 0}
              last={index === rows.length - 1}
              onEdit={(body) => edit(row.id, body)}
              onLeave={(was) => (row.body.trim() ? kept.flush() : remove(row.id, was))}
              onRemove={() => remove(row.id)}
              onMove={(by) => move(index, by)}
              onNext={() => focusAfter(row.id, newRef.current)}
            />
          ))}
        </ol>
      )}
      <div className={rowClass}>
        <span aria-hidden="true" className={markClass}>
          <span className={markLine}>
            <PlusIcon className="size-3.5" strokeWidth={1.5} />
          </span>
        </span>
        <Textarea
          ref={newRef}
          data-new-idea=""
          data-undo-through=""
          rows={1}
          variant="line"
          aria-label="New idea"
          placeholder={rows.length ? "Another idea" : "A loose idea, one line"}
          value={draft}
          maxLength={ideaMax}
          autoFocus={autoFocus}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setDraft(oneLine(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="ps-step-5 pt-step-1 text-ui text-destructive md:ps-0"
        >
          {error}
        </p>
      )}
      {kept.aside.map((words, i) => (
        <KeptAside key={i} what="The ideas" onUse={() => kept.takeAside(words)} onDrop={() => kept.dropAside(words)}>
          {words.ideas.map((idea) => idea.body).join("\n")}
        </KeptAside>
      ))}
    </section>
  );
}

/** Puts the cursor in the idea after this one, or in the blank row. */
function focusAfter(id: string, fallback: HTMLTextAreaElement | null) {
  const row = document.querySelector(`[data-idea="${CSS.escape(id)}"]`);
  const next = row?.nextElementSibling?.querySelector("textarea");
  (next ?? fallback)?.focus();
}

function IdeaRow({
  idea,
  number,
  first,
  last,
  onEdit,
  onLeave,
  onRemove,
  onMove,
  onNext,
}: {
  idea: Idea;
  number: number;
  first: boolean;
  last: boolean;
  onEdit: (body: string) => void;
  /** The cursor left the idea, which said `was` when it came: one emptied is taken out. */
  onLeave: (was: string) => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
  onNext: () => void;
}) {
  const was = useRef(idea.body);
  return (
    <li data-idea={idea.id} className={rowClass}>
      <span aria-hidden="true" className={markClass}>
        <span className={markLine}>
          <span className="size-1 rounded-full bg-current" />
        </span>
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <Textarea
          rows={1}
          variant="line"
          aria-label={`Idea ${number}`}
          value={idea.body}
          maxLength={ideaMax}
          onFocus={() => (was.current = idea.body)}
          onChange={(event) => onEdit(oneLine(event.target.value))}
          onBlur={() => onLeave(was.current)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onNext();
            } else if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
              event.preventDefault();
              onMove(event.key === "ArrowUp" ? -1 : 1);
            }
          }}
        />
      </div>
      {/* At the row's end, under the pointer or beside the cursor; they take no room until then, so a long idea wraps under them only while they show. */}
      <div className="hidden shrink-0 items-center gap-step-1 self-start ps-step-2 md:h-row pointer-fine:group-focus-within/row:flex pointer-fine:group-hover/row:flex">
        <Button
          type="button"
          variant="row"
          size="icon-sm"
          aria-label={`Move idea ${number} up`}
          title="Move up"
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUpIcon aria-hidden="true" strokeWidth={1.5} />
        </Button>
        <Button
          type="button"
          variant="row"
          size="icon-sm"
          aria-label={`Move idea ${number} down`}
          title="Move down"
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDownIcon aria-hidden="true" strokeWidth={1.5} />
        </Button>
        <Button
          type="button"
          variant="row"
          size="icon-sm"
          aria-label={`Remove idea ${number}`}
          title="Remove"
          onClick={onRemove}
        >
          <XIcon aria-hidden="true" strokeWidth={1.5} />
        </Button>
      </div>
      {/* Under a thumb there is no hover: the row's menu is always there, quiet, a thumb wide. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="quiet"
              size="icon-tap"
              aria-label={`More for idea ${number}`}
              className="hidden self-start pointer-coarse:inline-flex"
            />
          }
        >
          <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-label={`More for idea ${number}`}>
          <DropdownMenuGroup>
            <DropdownMenuItem disabled={first} onClick={() => onMove(-1)}>
              <ArrowUpIcon aria-hidden="true" />
              Move up
            </DropdownMenuItem>
            <DropdownMenuItem disabled={last} onClick={() => onMove(1)}>
              <ArrowDownIcon aria-hidden="true" />
              Move down
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={onRemove}>
            <XIcon aria-hidden="true" />
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
