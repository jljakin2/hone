"use client";

import {
  ArrowDownIcon,
  ArrowUpIcon,
  EllipsisIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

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
import {
  addIdeas,
  removeIdea,
  reorderIdeas,
  updateIdea,
  type PieceResult,
} from "@/lib/pieces/actions";
import { ideaMax } from "@/lib/pieces/piece-input";
import type { Idea } from "@/lib/pieces/queries";

import { holdLeaving, inOrder, persist } from "./attempt";

// An idea the server refused keeps the writer's words and says why under it.
type Row = Idea & { refused?: string };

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
 * end. Enter adds or saves an idea, leaving a field saves it, and emptying one
 * takes it out. Alt with an arrow key moves an idea; so do the row's buttons,
 * which come up under the pointer or the cursor, and on a phone its menu.
 * Nothing waits on the server (decision 0017): an idea gets its id here, so it
 * is a real row at once, and every change is sent behind the one before it.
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
  const [rows, setRows] = useState<Row[]>(ideas);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const [retrying, setRetrying] = useState(false);
  const newRef = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();

  // The list as the writer sees it, for changes sent after they were made.
  const current = useRef(rows);
  // The ideas the server has: what was loaded, and each add that landed.
  const landed = useRef(new Set(ideas.map((one) => one.id)));
  // One change at a time, in the order made, so an edit never lands before the
  // idea it changes. Ideas added while another change is on its way go together.
  const [queue] = useState(() => inOrder(setRetrying));
  const toAdd = useRef<string[]>([]);

  // An idea the server refused is not saved, so leaving asks first while one is.
  const anyRefused = rows.some((row) => row.refused);
  useEffect(() => (anyRefused ? holdLeaving() : undefined), [anyRefused]);

  function update(change: (rows: Row[]) => Row[]) {
    current.current = change(current.current);
    setRows(current.current);
  }

  function mark(id: string, refused: string | undefined) {
    update((all) => all.map((row) => (row.id === id ? { ...row, refused } : row)));
  }

  /** Runs a change after the ones before it. */
  function later(job: () => Promise<void>) {
    // A job that throws (a redirect the server answered with) does not stop the ones after it.
    queue.later(job).catch(() => {});
  }

  /** Sends a change until it reaches the server; one that lands clears an old alert. */
  async function send(action: () => Promise<PieceResult>) {
    const result = await persist(action, queue.retrying);
    if (!result.error) setError(undefined);
    return result;
  }

  // The order to send: the writer's, for the ideas the server has. One taken
  // out here but not yet on the server goes last, until its removal lands.
  function serverOrder() {
    const shown = current.current.filter((row) => landed.current.has(row.id)).map((row) => row.id);
    return [...shown, ...[...landed.current].filter((id) => !shown.includes(id))];
  }

  /** Sends ideas to the server. Refused together, each is tried alone, so only those at fault say so. */
  async function addNow(ids: string[]) {
    const batch = current.current.filter((row) => ids.includes(row.id)).map(({ id, body }) => ({ id, body }));
    if (!batch.length) return;
    const result = await send(() => addIdeas(pieceId, batch));
    if (!result.error) {
      for (const one of batch) landed.current.add(one.id);
    } else if (batch.length > 1) {
      for (const one of batch) await addNow([one.id]);
    } else {
      mark(batch[0].id, result.error);
    }
  }

  function add() {
    const body = draft.trim();
    if (!body) return;
    const id = crypto.randomUUID();
    setDraft("");
    update((all) => [...all, { id, body }]);
    if (toAdd.current.push(id) > 1) return;
    later(() => addNow(toAdd.current.splice(0)));
  }

  // An idea taken out leaves the list at once, and the bar offers it back.
  // It leaves the server only once that offer has passed, since its card,
  // its arrows and the paragraph under it go with it there and nothing could
  // bring those back. Until then, leaving the page asks first.
  const leaving = useRef<{ go: () => void } | null>(null);
  useEffect(() => () => leaving.current?.go(), []);

  function remove(id: string) {
    const index = current.current.findIndex((row) => row.id === id);
    const row = current.current[index];
    if (!row) return;
    // One taken out before this goes now: the bar offers one idea back.
    leaving.current?.go();
    update((all) => all.filter((one) => one.id !== id));
    newRef.current?.focus();

    const release = holdLeaving();
    const offer = { message: "Idea removed", undo: () => back() };
    const settled = () => {
      clearTimeout(timer);
      leaving.current = null;
      release();
      showStatus((said) => (said === offer ? null : said));
    };
    const back = () => {
      settled();
      update((all) => [...all.slice(0, index), row, ...all.slice(index)]);
    };
    const go = () => {
      settled();
      later(async () => {
        if (!landed.current.has(id)) return;
        const result = await send(() => removeIdea(pieceId, id));
        if (!result.error) {
          landed.current.delete(id);
          return;
        }
        setError(result.error);
        update((all) => [...all.slice(0, index), row, ...all.slice(index)]);
      });
    };
    const timer = setTimeout(go, undoFor);
    leaving.current = { go };
    showStatus(offer);
  }

  function save(id: string, body: string) {
    update((all) => all.map((row) => (row.id === id ? { ...row, body, refused: undefined } : row)));
    later(async () => {
      // An idea the server refused is added again with the writer's new words.
      if (!landed.current.has(id)) {
        await addNow([id]);
        if (landed.current.has(id)) await send(() => reorderIdeas(pieceId, serverOrder()));
        return;
      }
      const result = await send(() => updateIdea(pieceId, id, body));
      if (result.error) mark(id, result.error);
    });
  }

  function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= rows.length) return;
    const [a, b] = [rows[index].id, rows[to].id];
    const swap = (all: Row[]) => {
      const [i, j] = [all.findIndex((row) => row.id === a), all.findIndex((row) => row.id === b)];
      if (i < 0 || j < 0) return all;
      const next = [...all];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    };
    update(swap);
    later(async () => {
      const result = await send(() => reorderIdeas(pieceId, serverOrder()));
      if (!result.error) return;
      setError(result.error);
      update(swap);
    });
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
              onSave={(body) => save(row.id, body)}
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
      <p
        role="status"
        className="ps-step-5 pt-step-1 text-ui text-muted-foreground text-pretty empty:hidden md:ps-0"
      >
        {retrying ? "Not saved yet. Retrying." : ""}
      </p>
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
  onSave,
  onRemove,
  onMove,
  onNext,
}: {
  idea: Row;
  number: number;
  first: boolean;
  last: boolean;
  onSave: (body: string) => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
  onNext: () => void;
}) {
  const [draft, setDraft] = useState(idea.body);
  const refusedId = useId();

  function commit() {
    const body = draft.trim();
    if (!body) onRemove();
    // A refused idea is sent again as it is when the writer moves on from it.
    else if (body !== idea.body || idea.refused) onSave(body);
  }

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
          value={draft}
          maxLength={ideaMax}
          aria-invalid={idea.refused ? true : undefined}
          aria-describedby={idea.refused ? refusedId : undefined}
          onChange={(event) => setDraft(oneLine(event.target.value))}
          onBlur={commit}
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
        {idea.refused && (
          <p id={refusedId} className="text-ui text-destructive">
            {idea.refused}
          </p>
        )}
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
