"use client";

import { memo, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Textarea } from "@/components/ui/textarea";
import {
  joinWithNext,
  type Paragraph,
  paragraphText,
  putBack,
  reflow,
  type Sentence,
  sentenceAt,
  sentenceRanges,
  splitAt,
  textOf,
} from "@/lib/pieces/sentences";
import type { ParagraphPlace } from "@/lib/pieces/write-actions";
import { cn } from "@/lib/utils";

import { TriesBox } from "./tries-box";
import { useParagraphSave } from "./use-paragraph-save";

const newId = () => crypto.randomUUID();

// The marks drawn behind the page share its type and the Textarea's own
// padding, so a mark sits exactly under its sentence. The type comes from the
// element around them: `cn` would take `text-reading` for a colour and drop the
// backdrop's `text-transparent`.
const pageText = "px-2.5 py-2";

type EditorProps = {
  pieceId: string;
  place: ParagraphPlace;
  /** The paragraph's revision as loaded, 0 if it has never been saved. */
  revision: number;
  initial: Paragraph;
  /** The id of the heading that names the point this paragraph is under. */
  labelledBy: string;
  /** Whether this is the point the writer is working on, which shows its tools. */
  current: boolean;
  onFocus: () => void;
};

/**
 * A free paragraph under one point. Hone marks the sentence the cursor is in,
 * so the writer sees where it thinks the sentence starts and ends, and can
 * fix it. Another try at the sentence opens directly under it.
 */
export function ParagraphEditor({ pieceId, place, revision, initial, labelledBy, current, onFocus }: EditorProps) {
  const [paragraph, setParagraph] = useState(initial);
  const [caret, setCaret] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { status, error, save, flush } = useParagraphSave(pieceId, place, revision);
  const field = useRef<HTMLTextAreaElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  // Where to put the cursor when the page is back after the tries close.
  const returnTo = useRef<number | null>(null);

  const text = paragraphText(paragraph.placed);
  const ranges = sentenceRanges(paragraph.placed);
  const index = caret === null ? -1 : sentenceAt(paragraph.placed, caret);
  const sentence: Sentence | undefined = paragraph.placed[index];
  const openIndex = paragraph.placed.findIndex((one) => one.id === open);

  useLayoutEffect(() => {
    if (open || returnTo.current === null || !field.current) return;
    field.current.setSelectionRange(returnTo.current, returnTo.current);
    field.current.focus();
    returnTo.current = null;
  }, [open]);

  function change(next: Paragraph, now = false) {
    setParagraph(next);
    save(next, now);
  }

  function readCaret(element: HTMLTextAreaElement) {
    setCaret(element.selectionStart);
  }

  function openTries() {
    if (!sentence) return;
    setOpen(sentence.id);
  }

  function closeTries() {
    if (openIndex >= 0) returnTo.current = ranges[openIndex].end;
    setOpen(null);
  }

  function joinWith(other: number) {
    change(joinWithNext(paragraph, Math.min(index, other)), true);
  }

  function splitHere() {
    change(splitAt(paragraph, index, (caret ?? 0) - ranges[index].start, newId), true);
  }

  return (
    <div className="flex flex-col gap-2">
      {openIndex >= 0 ? (
        <div className={cn("rounded-lg border border-transparent whitespace-pre-wrap break-words text-reading", pageText)}>
          {/* Clicking the words goes back to the page; Close and Escape do the same from the keyboard. */}
          <span className="cursor-text" onClick={closeTries}>
            {text.slice(0, ranges[openIndex].start)}
            <mark className="rounded-sm bg-accent text-accent-foreground">
              {text.slice(ranges[openIndex].start, ranges[openIndex].end)}
            </mark>
          </span>
          <TriesBox
            sentence={paragraph.placed[openIndex]}
            onAdd={(next) => change(replace(paragraph, next), true)}
            onChoose={(next) => change(replace(paragraph, next), true)}
            onClose={closeTries}
          />
          <span className="cursor-text" onClick={closeTries}>
            {text.slice(ranges[openIndex].end).replace(/^[ \t]+/, "")}
          </span>
        </div>
      ) : (
        <div className="relative text-reading">
          <div
            ref={backdrop}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 overflow-hidden rounded-lg border border-transparent whitespace-pre-wrap break-words text-transparent",
              pageText,
            )}
          >
            {paragraph.placed.map((one, i) => (
              <SentenceMark key={one.id} sentence={one} current={i === index && focused} />
            ))}
          </div>
          <Textarea
            ref={field}
            aria-labelledby={labelledBy}
            value={text}
            placeholder="Write under this point…"
            variant="page"
            className="relative min-h-24 resize-none"
            onChange={(event) => {
              const element = event.currentTarget;
              change(reflow(paragraph, element.value, newId, element.selectionStart));
              readCaret(element);
            }}
            onSelect={(event) => readCaret(event.currentTarget)}
            onScroll={(event) => {
              if (backdrop.current) backdrop.current.scrollTop = event.currentTarget.scrollTop;
            }}
            onFocus={(event) => {
              setFocused(true);
              readCaret(event.currentTarget);
              onFocus();
            }}
            onBlur={() => {
              setFocused(false);
              void flush();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                openTries();
              }
            }}
          />
        </div>
      )}

      {current && openIndex < 0 && (
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="This sentence">
          <Button
            size="sm"
            variant="outline"
            disabled={!sentence}
            onClick={openTries}
            aria-keyshortcuts="Control+Enter Meta+Enter"
          >
            Another try
            <Kbd className="ms-1">Ctrl ↵</Kbd>
          </Button>
          <Button size="sm" variant="ghost" disabled={index < 1} onClick={() => joinWith(index - 1)}>
            Join with previous
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!sentence || index >= paragraph.placed.length - 1}
            onClick={() => joinWith(index + 1)}
          >
            Join with next
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!sentence || caret === null || caret <= ranges[index].start || caret >= ranges[index].end}
            onClick={splitHere}
          >
            Split here
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {paragraph.taken.length > 0 ? (
          <details className="group text-sm">
            <summary className="cursor-pointer text-xs text-muted-foreground">
              Taken out ({paragraph.taken.length})
            </summary>
            <ul aria-label="Taken out" className="mt-2 flex flex-col gap-2">
              {paragraph.taken.map((one) => (
                <li key={one.id} className="flex items-start justify-between gap-3 rounded-md border p-2">
                  <span className="min-w-0">
                    {textOf(one)}
                    <span className="block text-xs text-muted-foreground">{one.tries.length} tries</span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => change(putBack(paragraph, one.id, index >= 0 ? index : undefined), true)}
                  >
                    Put back
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <p aria-live="polite" className="text-xs text-muted-foreground text-pretty">
            {status === "saving" && "Saving…"}
            {status === "retrying" && "Not saved yet. Retrying."}
            {status === "saved" && "Saved"}
            {(status === "failed" || status === "stale") && <span className="text-destructive">{error}</span>}
          </p>
          {status === "failed" && (
            <Button size="xs" variant="outline" onClick={() => void flush()}>
              Try again
            </Button>
          )}
          {status === "stale" && (
            <Button size="xs" variant="outline" onClick={() => window.location.reload()}>
              Reload
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * One sentence's mark behind the page. A keystroke changes one or two
 * sentences; the rest keep their objects and are not drawn again, so typing
 * keeps up in a long piece.
 */
const SentenceMark = memo(function SentenceMark({ sentence, current }: { sentence: Sentence; current: boolean }) {
  return (
    <span>
      <span
        data-sentence={current ? "current" : undefined}
        className={cn(
          "rounded-sm",
          current && "bg-accent",
          sentence.tries.length > 1 && "underline decoration-muted-foreground decoration-dotted underline-offset-4",
        )}
      >
        {textOf(sentence)}
      </span>
      {sentence.gap}
    </span>
  );
});

function replace(paragraph: Paragraph, sentence: Sentence): Paragraph {
  return { ...paragraph, placed: paragraph.placed.map((one) => (one.id === sentence.id ? sentence : one)) };
}
