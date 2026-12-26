"use client";

import { ArrowDownIcon, ArrowUpIcon, XIcon } from "lucide-react";
import { useId, useRef } from "react";

import { KeptAside } from "@/components/saving/kept-aside";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ideaMax } from "@/lib/pieces/piece-input";
import type { Idea } from "@/lib/pieces/queries";
import { useDraft } from "@/lib/use-draft";
import { useKept } from "@/lib/use-kept";

import { typingPause } from "./paragraph-editor";
import { ideasStore } from "./piece-store";

const fieldClass =
  "h-8 border-transparent px-2 shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent";

/**
 * The writer's loose ideas, one line each, in their order, with a blank row at
 * the end. Enter adds an idea, and emptying one and leaving it takes it out.
 * Alt with an arrow key, or the buttons, move an idea. Nothing waits on the
 * server (decision 0017): an idea gets its id here, so it is a real row at
 * once. The list is kept whole on this device at every change and sent behind
 * it, so ideas typed offline or just before leaving are never lost. If the
 * list changed somewhere else meanwhile, that one is shown and this device's
 * waits beside it.
 */
export function IdeasList({ pieceId, ideas, autoFocus }: { pieceId: string; ideas: Idea[]; autoFocus?: boolean }) {
  const kept = useKept(ideasStore, pieceId, { ideas }, typingPause);
  const rows = kept.value.ideas;
  // The idea being typed in the blank row is kept on this device too, until it is added.
  const [draft, setDraft] = useDraft(`idea:${pieceId}`);
  const newRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const errorId = useId();
  const error = kept.refusal;

  function add() {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    kept.change({ ideas: [...rows, { id: crypto.randomUUID(), body }] }, true);
  }

  function remove(id: string) {
    kept.change({ ideas: rows.filter((row) => row.id !== id) }, true);
    newRef.current?.focus();
  }

  function edit(id: string, body: string) {
    kept.change({ ideas: rows.map((row) => (row.id === id ? { ...row, body } : row)) });
  }

  function move(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    [next[index], next[to]] = [next[to], next[index]];
    kept.change({ ideas: next }, true);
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
              onEdit={(body) => edit(row.id, body)}
              onLeave={() => (row.body.trim() ? kept.flush() : remove(row.id))}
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
      {kept.aside.map((words, i) => (
        <KeptAside key={i} what="The ideas" onUse={() => kept.takeAside(words)} onDrop={() => kept.dropAside(words)}>
          {words.ideas.map((idea) => idea.body).join("\n")}
        </KeptAside>
      ))}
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
  /** The cursor left the idea: one emptied is taken out. */
  onLeave: () => void;
  onRemove: () => void;
  onMove: (by: -1 | 1) => void;
  onNext: () => void;
}) {
  return (
    <li data-idea={idea.id} className="group relative flex items-center gap-2">
      <span aria-hidden="true" className="w-4 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
        {number}
      </span>
      {/* Narrowed on hover and focus, so the buttons after it never cover its text. */}
      <div className="min-w-0 flex-1 group-hover:pe-20 group-focus-within:pe-20 pointer-coarse:pe-20">
        <Input
          aria-label={`Idea ${number}`}
          value={idea.body}
          maxLength={ideaMax}
          onChange={(event) => onEdit(event.target.value)}
          onBlur={onLeave}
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
