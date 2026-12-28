"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { loadedEditor } from "@/components/editor/load";
import type { FieldMark } from "@/components/editor/live-editor";
import {
  MarkdownField,
  type MarkdownFieldHandle,
} from "@/components/editor/markdown-field";
import { ArrowDownToLineIcon, ArrowUpToLineIcon, EllipsisIcon, SplitIcon } from "lucide-react";

import { offerUndo } from "@/components/tags/undo";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import {
  joinWithNext,
  type Paragraph,
  paragraphText,
  putBack,
  takeBack,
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
  /** What an empty paragraph says it is for: its card's own words. */
  placeholder?: string;
  /** Told when the paragraph gains its first words or loses its last. */
  onWritten?: (written: boolean) => void;
  /** Stands at the start of the line under the paragraph: the mark for an order the arrows leave open here. */
  mark?: React.ReactNode;
};

/**
 * A free paragraph under one point, in Markdown that reads as it is typed, as
 * a note's body does, with no box around it: it reads as the page it will be.
 * Hone marks the sentence the cursor is in, so the writer sees where it thinks
 * the sentence starts and ends, and can fix it. Another try at the sentence
 * opens directly under it. The line under the paragraph is the space before
 * the next one, and holds what this one needs only while it is being written:
 * a way to another try, a menu for the rest, and whether it is saved.
 *
 * Every change is kept on this device at once and sent a moment after typing
 * stops, so words typed offline, or just before leaving, are never lost. If
 * the paragraph changed somewhere else meanwhile, that copy is shown and this
 * device's words wait beside it.
 */
export function ParagraphEditor({
  pieceId,
  place,
  initial,
  labelledBy,
  current,
  onFocus,
  placeholder,
  onWritten,
  mark,
}: EditorProps) {
  const kept = useKept(paragraphStore, keptUnder(pieceId, place), { pieceId, place, paragraph: initial }, typingPause);
  const paragraph = kept.value.paragraph;
  const [caret, setCaret] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showTaken, setShowTaken] = useState(false);
  // The tools wait for the writer's first visit: a page just opened is only its words.
  const [visited, setVisited] = useState(false);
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
      // Only where the writer is: a page being read is its words alone.
      if (focused && paragraph.placed[i].tries.length > 1) drawn.push({ from: start, to: end, className: triesMark });
      if (i === index && focused) drawn.push({ from: start, to: end, className: currentMark, attributes: { "data-sentence": "current" } });
    });
    return drawn;
  }, [paragraph.placed, index, focused]);

  useLayoutEffect(() => {
    if (open || returnTo.current === null || !field.current) return;
    field.current.focusAt(returnTo.current);
    returnTo.current = null;
  }, [open]);

  // A sentence deleted from the text is kept, and right after it goes the bar
  // says so and offers it back where it stood.
  const now = useRef<{ paragraph: Paragraph; change: (next: Paragraph, now?: boolean) => void } | null>(null);
  const offered = useRef<string[]>([]);
  useEffect(
    () => () => {
      for (const id of offered.current) toast.close(id);
      offered.current = [];
    },
    [],
  );
  // The sentences as they stood before the deletes still on offer, so each Undo finds its place whatever the order.
  const stood = useRef<string[]>([]);
  // The paragraph as each delete found it, for "Put back" under the paragraph: while this page is open a sentence
  // returns to where it stood. One taken out before the page opened goes after the sentence the cursor is in.
  const found = useRef(new Map<string, Paragraph>());
  // One offer per delete, each with its own toast. The toast is never the only way back: what it offers is
  // already under the paragraph as taken out, and stays there when the toast goes.
  function offerBack(before: Paragraph, after: Paragraph, out: Sentence[]) {
    const here = before.placed.map((one) => one.id);
    const known = stood.current.filter((id) => here.includes(id));
    if (known.length !== here.length || known.some((id, i) => id !== here[i])) stood.current = here;
    const ids = out.map((one) => one.id);
    for (const id of ids) found.current.set(id, before);
    offered.current.push(
      offerUndo({
        title: out.length === 1 ? "Sentence taken out" : `${out.length} sentences taken out`,
        undo: () => {
          const here = now.current;
          if (!here || !here.paragraph.taken.some((one) => ids.includes(one.id))) return;
          // Nothing changed since: the paragraph exactly as it was, spaces and all. Otherwise each goes back to its old place.
          const untouched =
            ids.every((id) => here.paragraph.taken.some((one) => one.id === id)) &&
            here.paragraph.placed.length === after.placed.length &&
            here.paragraph.placed.every((one, i) => one.id === after.placed[i].id && textOf(one) === textOf(after.placed[i]) && one.gap === after.placed[i].gap);
          here.change(
            untouched
              ? { placed: before.placed, taken: here.paragraph.taken.filter((one) => !ids.includes(one.id)) }
              : takeBack(here.paragraph, before, ids, stood.current),
            true,
          );
        },
      }),
    );
  }

  function change(next: Paragraph, now = false) {
    kept.change({ ...kept.value, paragraph: next }, now);
    const written = next.placed.length > 0;
    if (written !== paragraph.placed.length > 0) onWritten?.(written);
    const had = new Set(paragraph.taken.map((one) => one.id));
    const out = next.taken.filter((one) => !had.has(one.id));
    // Only what left the text just now: a sentence leaving the list by Put back or by a choice of try is not a delete.
    const placed = new Set(paragraph.placed.map((one) => one.id));
    const left = out.filter((one) => placed.has(one.id));
    if (left.length) offerBack(paragraph, next, left);
  }

  useEffect(() => {
    now.current = { paragraph, change };
  });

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

  const tries = sentence?.tries.length ?? 0;
  const canJoinBefore = Boolean(sentence) && index > 0;
  const canJoinNext = Boolean(sentence) && index < paragraph.placed.length - 1;
  const canSplit =
    Boolean(sentence) &&
    caret !== null &&
    caret > ranges[index].start &&
    caret < ranges[index].end;

  return (
    <div className="flex flex-col">
      {openIndex >= 0 ? (
        <div className="whitespace-pre-wrap break-words text-reading">
          {/* Clicking the words goes back to the page; Done and Escape do the same from the keyboard. */}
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
          // An empty paragraph is one line: on a phone a thumb anywhere in a taller place lands in it.
          className={cn("relative text-reading", !text && "max-md:flex max-md:min-h-touch max-md:flex-col max-md:justify-center")}
          onClick={(event) => {
            if (!text && event.target === event.currentTarget) field.current?.focusAt(0);
          }}
          onFocus={(event) => {
            // Not from a drawer the field opened, which sits elsewhere in the page.
            if (!event.currentTarget.contains(event.target)) return;
            setFocused(true);
            setVisited(true);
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
            placeholder={placeholder ?? "Write under this point…"}
            variant="page"
            oneOfMany
            marks={marks}
            backdrop={() => (
              <div className="min-h-full whitespace-pre-wrap break-words text-transparent">
                {paragraph.placed.map((one, i) => (
                  <SentenceMark key={one.id} sentence={one} current={i === index && focused} tried={focused && one.tries.length > 1} />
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

      {/* The space between two paragraphs. It is always this tall, so nothing moves when its tools come and go. */}
      <div
        data-paragraph-foot=""
        className="-ms-step-2 mb-step-3 flex min-h-touch items-center gap-step-1 text-caption text-muted-foreground md:min-h-9"
      >
        {mark}
        {current && visited && openIndex < 0 && (
          <div
            className="flex items-center gap-step-1"
            role="toolbar"
            aria-label="This sentence"
          >
            {sentence && (
              <Button
                size="tap"
                variant="quiet"
                onClick={openTries}
                aria-label="Another try"
                aria-keyshortcuts="Control+Enter Meta+Enter"
              >
                {tries > 1 ? `${tries} tries` : "Another try"}
                <Kbd className="ms-step-1 max-md:hidden">Ctrl ↵</Kbd>
              </Button>
            )}
            {/* Everything else a sentence or its paragraph offers, asked for. Only what can be done now is listed. */}
            {(canJoinBefore || canJoinNext || canSplit) && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      size="icon-tap"
                      variant="quiet"
                      aria-label="More for this paragraph"
                    />
                  }
                >
                  <EllipsisIcon aria-hidden="true" strokeWidth={1.5} />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  aria-label="More for this paragraph"
                >
                  <DropdownMenuGroup>
                      {canJoinBefore && (
                        <DropdownMenuItem onClick={() => joinWith(index - 1)}>
                          <ArrowUpToLineIcon aria-hidden="true" />
                          Join with the sentence before
                        </DropdownMenuItem>
                      )}
                      {canJoinNext && (
                        <DropdownMenuItem onClick={() => joinWith(index + 1)}>
                          <ArrowDownToLineIcon aria-hidden="true" />
                          Join with the sentence after
                        </DropdownMenuItem>
                      )}
                      {canSplit && <DropdownMenuItem onClick={splitHere}><SplitIcon aria-hidden="true" />Split at the cursor</DropdownMenuItem>}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
        {/* What was deleted from this paragraph is kept, and the page always says so. */}
        {paragraph.taken.length > 0 && (
          <Button
            size="tap"
            variant="quiet"
            aria-expanded={showTaken}
            onClick={() => setShowTaken(!showTaken)}
          >
            {paragraph.taken.length} taken out
          </Button>
        )}
        {/* Saving is said in one place for the whole app; only what needs the writer here is said here. */}
        <p role="alert" className="ms-auto text-caption text-destructive text-pretty empty:hidden">
          {refusal}
        </p>
      </div>
      {showTaken && paragraph.taken.length > 0 && (
        <ul aria-label="Taken out" className="flex flex-col pb-step-3">
          {paragraph.taken.map((one) => (
            <li
              key={one.id}
              className="flex items-start justify-between gap-step-3 border-t py-step-2 text-ui text-muted-foreground"
            >
              <span className="min-w-0 text-pretty">
                {textOf(one)}
                <span className="block text-caption">
                  {one.tries.length} tries
                </span>
              </span>
              <Button
                size="tap"
                variant="ghost"
                onClick={() => {
                  const before = found.current.get(one.id);
                  change(
                    before ? takeBack(paragraph, before, [one.id], stood.current) : putBack(paragraph, one.id, index >= 0 ? index : undefined),
                    true,
                  );
                }}
              >
                Put back
              </Button>
            </li>
          ))}
        </ul>
      )}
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
const SentenceMark = memo(function SentenceMark({ sentence, current, tried }: { sentence: Sentence; current: boolean; tried: boolean }) {
  return (
    <span>
      <span
        data-sentence={current ? "current" : undefined}
        className={cn(current ? currentMark : "rounded-sm", tried && triesMark)}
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
