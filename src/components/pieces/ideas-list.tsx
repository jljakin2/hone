"use client";

import { ArrowDownIcon, ArrowUpIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addIdeas, removeIdea, reorderIdeas, updateIdea, type PieceResult } from "@/lib/pieces/actions";
import { ideaMax } from "@/lib/pieces/piece-input";
import type { Idea } from "@/lib/pieces/queries";

import { holdLeaving, inOrder, persist } from "./attempt";

// An idea the server refused keeps the writer's words and says why under it.
type Row = Idea & { refused?: string };

const fieldClass =
  "h-8 border-transparent px-2 shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent";

/**
 * The writer's loose ideas, one line each, in their order, with a blank row at
 * the end. Enter adds or saves an idea, leaving a field saves it, and emptying
 * one takes it out. Alt with an arrow key, or the buttons, move an idea.
 * Nothing waits on the server (decision 0017): an idea gets its id here, so it
 * is a real row at once, and every change is sent behind the one before it.
 */
export function IdeasList({ pieceId, ideas, autoFocus }: { pieceId: string; ideas: Idea[]; autoFocus?: boolean }) {
  const [rows, setRows] = useState<Row[]>(ideas);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const [retrying, setRetrying] = useState(false);
  const newRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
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

  function remove(id: string) {
    const index = current.current.findIndex((row) => row.id === id);
    const row = current.current[index];
    update((all) => all.filter((one) => one.id !== id));
    newRef.current?.focus();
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
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="text-sm font-medium">
        Ideas
      </h2>
      {rows.length > 0 && (
        <ol aria-label="Ideas" className="flex flex-col gap-px">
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
      <div className="flex items-center gap-2 ps-6">
        <Input
          ref={newRef}
          aria-label="New idea"
          placeholder={rows.length ? "Another idea" : "A loose idea, one line"}
          value={draft}
          maxLength={ideaMax}
          autoFocus={autoFocus}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          className={fieldClass}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="ps-8 text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="ps-8 text-sm text-muted-foreground text-pretty empty:hidden">
        {retrying ? "Not saved yet. Retrying." : ""}
      </p>
    </section>
  );
}

/** Puts the cursor in the idea after this one, or in the blank row. */
function focusAfter(id: string, fallback: HTMLInputElement | null) {
  const row = document.querySelector(`[data-idea="${CSS.escape(id)}"]`);
  const next = row?.nextElementSibling?.querySelector("input");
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
    <li data-idea={idea.id} className="group relative flex items-center gap-2">
      <span aria-hidden="true" className="w-4 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
        {number}
      </span>
      {/* Narrowed on hover and focus, so the buttons after it never cover its text. */}
      <div className="min-w-0 flex-1 group-hover:pe-20 group-focus-within:pe-20 pointer-coarse:pe-20">
        <Input
          aria-label={`Idea ${number}`}
          value={draft}
          maxLength={ideaMax}
          aria-invalid={idea.refused ? true : undefined}
          aria-describedby={idea.refused ? refusedId : undefined}
          onChange={(event) => setDraft(event.target.value)}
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
          className={fieldClass}
        />
        {idea.refused && (
          <p id={refusedId} className="px-2 text-sm text-destructive">
            {idea.refused}
          </p>
        )}
      </div>
      {/* Over the end of the field, shown on hover and focus, and always on a touch screen. */}
      <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center pe-1 opacity-0 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100">
        <Button
          variant="muted"
          size="icon-xs"
          aria-label={`Move idea ${number} up`}
          disabled={first}
          onClick={() => onMove(-1)}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          variant="muted"
          size="icon-xs"
          aria-label={`Move idea ${number} down`}
          disabled={last}
          onClick={() => onMove(1)}
        >
          <ArrowDownIcon />
        </Button>
        <Button
          variant="muted"
          size="icon-xs"
          aria-label={`Remove idea ${number}`}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </div>
    </li>
  );
}
