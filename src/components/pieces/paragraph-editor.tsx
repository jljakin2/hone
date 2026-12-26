"use client";

import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";

import { loadedEditor } from "@/components/editor/load";
import type { FieldMark } from "@/components/editor/live-editor";
import { MarkdownField, type MarkdownFieldHandle } from "@/components/editor/markdown-field";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  joinWithNext,
  type Paragraph,
  paragraphText,
  putBack,
  recut,
  reflow,
  type Sentence,
  sentenceAt,
  sentenceRanges,
  splitAt,
  textOf,
} from "@/lib/pieces/sentences";
import type { ParagraphPlace } from "@/lib/pieces/write-actions";
import { cn } from "@/lib/utils";

import { KeptAside } from "@/components/saving/kept-aside";
import { useKept } from "@/lib/use-kept";

import { paragraphStore } from "./piece-store";
import { TriesBox } from "./tries-box";

// How long typing pauses before the paragraph is sent. It is kept on this device at every key.
export const typingPause = 800;

/** What a paragraph is kept under on this device: its idea or primitive, since one not saved yet has no lasting id. */
export function keptUnder(pieceId: string, place: ParagraphPlace) {
  if (place.ideaId) return `idea:${place.ideaId}`;
  if (place.noteId) return `note:${pieceId}:${place.noteId}`;
  return `gone:${place.id}`;
}

const newId = () => crypto.randomUUID();

// The marks drawn behind the page share its type and the Textarea's own
// padding, so a mark sits exactly under its sentence. The type comes from the
// element around them: `cn` would take `text-reading` for a colour and drop the
// backdrop's `text-transparent`.
const pageText = "px-2.5 py-2";

// The sentence the cursor is in, and one with more than one try. The editor
// draws them over the formatted words; the textarea, behind its plain ones.
const currentMark = "rounded-sm bg-accent";
const triesMark = "underline decoration-muted-foreground decoration-dotted underline-offset-4";

type EditorProps = {
  pieceId: string;
  place: ParagraphPlace;
  initial: Paragraph;
  /** The id of the heading that names the point this paragraph is under. */
  labelledBy: string;
  /** Whether this is the point the writer is working on, which shows its tools. */
  current: boolean;
  onFocus: () => void;
};

/**
 * A free paragraph under one point, in Markdown that reads as it is typed, as
 * a note's body does. Hone marks the sentence the cursor is in, so the writer
 * sees where it thinks the sentence starts and ends, and can fix it. Another
 * try at the sentence opens directly under it.
 *
 * Every change is kept on this device at once and sent a moment after typing
 * stops, so words typed offline, or just before leaving, are never lost. If
 * the paragraph changed somewhere else meanwhile, that copy is shown and this
 * device's words wait beside it.
 */
export function ParagraphEditor({ pieceId, place, initial, labelledBy, current, onFocus }: EditorProps) {
  const kept = useKept(paragraphStore, keptUnder(pieceId, place), { pieceId, place, paragraph: initial }, typingPause);
  const paragraph = kept.value.paragraph;
  const [caret, setCaret] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const { flush, refusal } = kept;
  const field = useRef<MarkdownFieldHandle>(null);
  // Where to put the cursor when the page is back after the tries close.
  const returnTo = useRef<number | null>(null);

  const text = paragraphText(paragraph.placed);
  const ranges = sentenceRanges(paragraph.placed);
  const index = caret === null ? -1 : sentenceAt(paragraph.placed, caret);
  const sentence: Sentence | undefined = paragraph.placed[index];
  const openIndex = paragraph.placed.findIndex((one) => one.id === open);
  // With the tries open the words around them stay formatted, once the editor is here to draw them.
  const Formatted = loadedEditor()?.Formatted;
  const around = (from: number, to: number) => (Formatted ? <Formatted text={text} from={from} to={to} /> : text.slice(from, to));
  const marks = useMemo(() => {
    const drawn: FieldMark[] = [];
    sentenceRanges(paragraph.placed).forEach(({ start, end }, i) => {
      if (paragraph.placed[i].tries.length > 1) drawn.push({ from: start, to: end, className: triesMark });
      if (i === index && focused) drawn.push({ from: start, to: end, className: currentMark, attributes: { "data-sentence": "current" } });
    });
    return drawn;
  }, [paragraph.placed, index, focused]);

  useLayoutEffect(() => {
    if (open || returnTo.current === null || !field.current) return;
    field.current.focusAt(returnTo.current);
    returnTo.current = null;
  }, [open]);

  function change(next: Paragraph, now = false) {
    kept.change({ ...kept.value, paragraph: next }, now);
  }

  // A paragraph stored before sentences ended after their closing marks is cut
  // anew once the writer works in it, never just by opening the page.
  function openTries() {
    const fixed = recut(paragraph);
    const one = caret === null ? undefined : fixed.placed[sentenceAt(fixed.placed, caret)];
    if (!one) return;
    if (fixed !== paragraph) change(fixed, true);
    setOpen(one.id);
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
            {around(0, ranges[openIndex].start)}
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
            {around(ranges[openIndex].end + (/^[ \t]*/.exec(text.slice(ranges[openIndex].end))?.[0].length ?? 0), text.length)}
          </span>
        </div>
      ) : (
        <div
          className="relative text-reading"
          onFocus={(event) => {
            // Not from a drawer the field opened, which sits elsewhere in the page.
            if (!event.currentTarget.contains(event.target)) return;
            setFocused(true);
            onFocus();
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.target)) return;
            setFocused(false);
            flush();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              openTries();
            }
          }}
        >
          <MarkdownField
            ref={field}
            labelledBy={labelledBy}
            value={text}
            placeholder="Write under this point…"
            variant="page"
            oneOfMany
            marks={marks}
            backdrop={() => (
              <div
                className={cn(
                  "min-h-full rounded-lg border border-transparent whitespace-pre-wrap break-words text-transparent",
                  pageText,
                )}
              >
                {paragraph.placed.map((one, i) => (
                  <SentenceMark key={one.id} sentence={one} current={i === index && focused} />
                ))}
              </div>
            )}
            onChange={(value, at) => {
              change(reflow(recut(paragraph), value, newId, at));
              setCaret(at);
            }}
            onSelect={setCaret}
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
        {/* Saving is said in one place for the whole app; only what needs the writer here is said here. */}
        <p role="alert" className="text-xs text-destructive text-pretty empty:hidden">
          {refusal}
        </p>
      </div>
      {kept.aside.map((words, i) => (
        <KeptAside
          key={i}
          what="This paragraph"
          // The words go under the paragraph as the server has it now.
          onUse={() => kept.takeAside(words, { ...kept.value, paragraph: words.paragraph })}
          onDrop={() => kept.dropAside(words)}
        >
          {paragraphText(words.paragraph.placed)}
        </KeptAside>
      ))}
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
        className={cn(current ? currentMark : "rounded-sm", sentence.tries.length > 1 && triesMark)}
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
