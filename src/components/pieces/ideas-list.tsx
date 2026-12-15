"use client";

import { ArrowDownIcon, ArrowUpIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addIdeas, removeIdea, reorderIdeas, updateIdea, type PieceResult } from "@/lib/pieces/actions";
import { ideaMax } from "@/lib/pieces/piece-input";
import type { Idea } from "@/lib/pieces/queries";

import { attempt, holdLeaving } from "./attempt";

// `key` stays the same while an idea added here waits for its id.
type Row = Idea & { key: string; pending?: boolean };

const fieldClass =
  "h-8 border-transparent px-2 shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent";

/**
 * The writer's loose ideas, one line each, in their order, with a blank row at
 * the end. Enter adds or saves an idea, leaving a field saves it, and emptying
 * one takes it out. Alt with an arrow key, or the buttons, move an idea.
 */
export function IdeasList({ pieceId, ideas, autoFocus }: { pieceId: string; ideas: Idea[]; autoFocus?: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => ideas.map((idea) => ({ ...idea, key: idea.id })));
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const newRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const errorId = useId();

  // On failure the list goes back to how it was, and says so.
  async function run(action: () => Promise<PieceResult>, before?: Row[]) {
    const { error } = await attempt(action);
    setError(error);
    if (error && before) setRows(before);
  }

  // Ideas wait here while earlier ones are saving, then go together. Ideas
  // that failed to save stay listed and waiting, and Enter tries them again.
  const waiting = useRef<Row[]>([]);
  const sending = useRef(false);
  const releaseFailed = useRef<() => void>(undefined);
  useEffect(() => () => releaseFailed.current?.(), []);

  function add() {
    const body = draft.trim();
    if (body) {
      const id = `pending-${crypto.randomUUID()}`;
      const temp = { id, key: id, body, pending: true };
      setDraft("");
      setRows((current) => [...current, temp]);
      waiting.current.push(temp);
    }
    if (waiting.current.length && !sending.current) void send();
  }

  async function send() {
    sending.current = true;
    setError(undefined);
    while (waiting.current.length) {
      const batch = waiting.current.splice(0);
      const result = await attempt(() => addIdeas(pieceId, batch.map((row) => row.body)));
      const saved = "ideas" in result ? result.ideas : undefined;
      if (saved?.length !== batch.length) {
        waiting.current.unshift(...batch);
        releaseFailed.current ??= holdLeaving();
        setError(result.error);
        break;
      }
      const byTemp = new Map(batch.map((row, n) => [row.id, { ...saved[n], key: row.key }]));
      setRows((current) => current.map((row) => byTemp.get(row.id) ?? row));
    }
    if (!waiting.current.length) {
      releaseFailed.current?.();
      releaseFailed.current = undefined;
    }
    sending.current = false;
  }

  function remove(id: string) {
    setRows(rows.filter((row) => row.id !== id));
    newRef.current?.focus();
    void run(() => removeIdea(pieceId, id), rows);
  }

  function save(id: string, body: string) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, body } : row)));
    void run(() => updateIdea(pieceId, id, body));
  }

  function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= rows.length || rows[index].pending || rows[to].pending) return;
    const next = [...rows];
    [next[index], next[to]] = [next[to], next[index]];
    setRows(next);
    void run(() => reorderIdeas(pieceId, next.filter((row) => !row.pending).map((row) => row.id)), rows);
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
              key={row.key}
              idea={row}
              number={index + 1}
              first={index === 0}
              last={index === rows.length - 1}
              onSave={(body) => save(row.id, body)}
              onRemove={() => remove(row.id)}
              onMove={(by) => move(index, by)}
              onNext={() => focusAfter(row.key, newRef.current)}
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

  function commit() {
    const body = draft.trim();
    if (!body) onRemove();
    else if (body !== idea.body) onSave(body);
  }

  return (
    <li data-idea={idea.key} className="group relative flex items-center gap-2">
      <span aria-hidden="true" className="w-4 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
        {number}
      </span>
      {/* Narrowed on hover and focus, so the buttons after it never cover its text. */}
      <div className="min-w-0 flex-1 group-hover:pe-20 group-focus-within:pe-20 pointer-coarse:pe-20">
        <Input
          aria-label={`Idea ${number}`}
          value={draft}
          maxLength={ideaMax}
          readOnly={idea.pending}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (!idea.pending) commit();
          }}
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
      </div>
      {/* Over the end of the field, shown on hover and focus, and always on a touch screen. */}
      <div className="pointer-events-none absolute inset-y-0 end-0 flex items-center pe-1 opacity-0 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100">
        <Button
          variant="muted"
          size="icon-xs"
          aria-label={`Move idea ${number} up`}
          disabled={first || idea.pending}
          onClick={() => onMove(-1)}
        >
          <ArrowUpIcon />
        </Button>
        <Button
          variant="muted"
          size="icon-xs"
          aria-label={`Move idea ${number} down`}
          disabled={last || idea.pending}
          onClick={() => onMove(1)}
        >
          <ArrowDownIcon />
        </Button>
        <Button
          variant="muted"
          size="icon-xs"
          aria-label={`Remove idea ${number}`}
          disabled={idea.pending}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </div>
    </li>
  );
}
