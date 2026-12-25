"use client";

import { cva } from "class-variance-authority";
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";

import { imageFiles } from "@/components/inbox/editable";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import type { EmbedSource } from "@/lib/editor/embeds";

import type { NoteLinks } from "@/lib/editor/live-preview";

import type { FieldMark, LiveEditor } from "./live-editor";
import { loadEditor, loadedEditor, onEditorLoaded } from "./load";

/** What the page around a field can do with it, whether it is still the textarea or the editor. */
export type MarkdownFieldHandle = {
  focus(): void;
  /** Focuses the field with the cursor at this place in the words. */
  focusAt(offset: number): void;
  hasFocus(): boolean;
};

type Variant = "bare" | "sheet" | "card" | "page";

const fieldVariants = cva("relative flex min-w-0 flex-col", {
  variants: {
    variant: {
      // A note's words on its page.
      bare: "",
      // A capture on its own page; quiet, it gives way to the card's link.
      card: "data-[quiet=true]:sr-only",
      // The inbox's capture: filling its drawer on a phone, tall in its dialog on a computer.
      sheet: "min-h-24 flex-1 md:max-h-[50vh] md:min-h-60",
      // A paragraph on the essay's page: in a box, as the textarea it starts as.
      page: "",
    },
  },
});

// In the capture's drawer, Base UI pads the editor's scroller inline to clear a
// phone's keyboard, measuring while the drawer is still shrinking onto it. The
// drawer ends on the keyboard, so that room would only shrink the words.
// eslint-disable-next-line outtrue/no-important -- it overrides Base UI's inline style, which no class can
const sheetEditor = "[--field-pad:--spacing(1)] [&_.cm-scroller]:pb-0!";

// The editor on the essay's page has the textarea's box, padding and focus ring.
const pageEditor =
  "min-h-24 rounded-lg border border-input transition-colors [--field-pad-inline:--spacing(2.5)] [--field-pad:--spacing(2)] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50";

const noMarks: FieldMark[] = [];

/**
 * A position in the textarea, where every line break is one character, as a
 * position in the stored text, where a Windows "\r\n" is two.
 */
export function storedOffset(stored: string, offset: number): number {
  let seen = 0;
  for (let at = 0; at < stored.length; at++) {
    if (seen >= offset) return at;
    if (stored[at] === "\r" && stored[at + 1] === "\n") at++;
    seen++;
  }
  return stored.length;
}

const noChange = () => () => {};

// Fields waiting to take the editor, when a page holds many. One is built at
// a time, when the browser is idle, only near the screen (a screen's height
// above or below it), and not while the writer scrolls or types, so building
// never costs a frame they are using.
const waiting = new Map<Element, () => void>();
const near = new Set<Element>();
// How long the page must be left alone after a scroll or a key before a field is built.
const busyPause = 300;
let busyUntil = 0;
let scheduled = false;
let observer: IntersectionObserver | null | undefined;
let listening = false;

function busy() {
  busyUntil = performance.now() + busyPause;
}

function watchPage() {
  if (!listening) {
    listening = true;
    for (const type of ["scroll", "wheel", "touchmove", "keydown"]) {
      window.addEventListener(type, busy, { capture: true, passive: true });
    }
  }
  if (observer !== undefined) return;
  observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) near.add(entry.target);
              else near.delete(entry.target);
            }
            schedule();
          },
          { rootMargin: "100% 0px" },
        )
      : null;
}

const nearScreen = (element: Element) => observer === null || near.has(element);

function schedule(delay = 0) {
  if (scheduled || ![...waiting.keys()].some(nearScreen)) return;
  scheduled = true;
  const run = () => {
    scheduled = false;
    buildNext();
  };
  const whenIdle = () => (typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 1000 }) : setTimeout(run, 0));
  if (delay > 0) setTimeout(whenIdle, delay);
  else whenIdle();
}

function buildNext() {
  const wait = busyUntil - performance.now();
  if (wait > 0) return schedule(wait);
  for (const [element, create] of waiting) {
    if (!nearScreen(element)) continue;
    leave(element);
    create();
    break;
  }
  schedule();
}

function leave(element: Element) {
  waiting.delete(element);
  near.delete(element);
  observer?.unobserve(element);
  if (waiting.size) return;
  observer?.disconnect();
  observer = undefined;
}

/** Builds this field's editor in its turn. Returns a way to leave the queue. */
function queueSwap(element: Element, create: () => void): () => void {
  watchPage();
  waiting.set(element, create);
  observer?.observe(element);
  schedule();
  return () => {
    if (waiting.get(element) === create) leave(element);
  };
}

/** Holds the editor once it has taken the textarea's place, for the render to read. */
function createSwap() {
  let editor: LiveEditor | null = null;
  const listeners = new Set<() => void>();
  return {
    editor: () => editor,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: LiveEditor | null) {
      editor = next;
      for (const listener of listeners) listener();
    },
  };
}

/**
 * The writer's words, in Markdown, shown as they will read: headings, bold,
 * lists, tasks, quotes, links and code rendered as they are typed, with the
 * marks back under the cursor, as Obsidian's live preview does. Selecting
 * offers a toolbar, and a slash at the start of a line offers blocks.
 *
 * What is kept is the plain Markdown string, byte for byte. Until the editor
 * has loaded, the field is the plain textarea it always was. The editor then
 * takes its place in one step, with the same words, selection and cursor,
 * never during an IME composition or a mouse selection, so no key is lost.
 */
export function MarkdownField({
  ref,
  value,
  onChange,
  id,
  label,
  labelledBy,
  placeholder,
  variant,
  quiet,
  className,
  onPasteFiles,
  onSelect,
  marks = noMarks,
  backdrop,
  oneOfMany = false,
  phoneBar = "fixed",
  images,
  links = null,
  onOpenLink,
  preview,
}: {
  ref?: Ref<MarkdownFieldHandle>;
  value: string;
  /** The words as typed, and where the cursor is in them. */
  onChange(value: string, caret: number): void;
  id?: string;
  /** The field's name; or `labelledBy`, the id of what names it. */
  label?: string;
  labelledBy?: string;
  placeholder?: string;
  variant: Variant;
  quiet?: boolean;
  className?: string;
  /** Images pasted into the field. */
  onPasteFiles?(files: File[]): void;
  /** Where the cursor is, when it moves or the field takes focus. */
  onSelect?(caret: number): void;
  /** Spans the page marks over the words in the editor, such as the sentence the cursor is in. */
  marks?: FieldMark[];
  /** What the page draws behind the textarea, scrolled with it, until the editor takes its place. */
  backdrop?: () => ReactNode;
  /**
   * One of many fields on the page, such as an essay's paragraphs: each starts
   * as the textarea and takes the editor in its turn, one a task, the one with
   * the cursor first, so the page never waits for them all.
   */
  oneOfMany?: boolean;
  /** On a phone, the toolbar sits over the keyboard (`fixed`), or at the field's foot where the field already does (`inline`). */
  phoneBar?: "fixed" | "inline";
  /** Where the images the words embed are found, to show them where they sit. Fixed for the field's life. */
  images?: EmbedSource;
  /** Which notes the words' wikilinks name. Without it a wikilink is drawn as a link and leads nowhere. */
  links?: NoteLinks | null;
  /** A link to another note was pressed. */
  onOpenLink?(noteId: string, newTab: boolean): void;
  /** The words as they read, shown until the editor has loaded in place of the plain text with its marks. */
  preview?: ReactNode;
}) {
  const uid = useId();
  const editorModule = useSyncExternalStore(onEditorLoaded, loadedEditor, () => null);
  // Ready when the field mounts: no textarea at all, the editor from the first
  // frame. Not while hydrating, where the page must match the server's textarea.
  const hydrating = useSyncExternalStore(noChange, () => false, () => true);
  const [readyAtMount] = useState(() => !oneOfMany && !hydrating && loadedEditor() !== null);
  const [swap] = useState(createSwap);
  const editor = useSyncExternalStore(swap.subscribe, swap.editor, swap.editor);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const latest = useRef({ value, onChange, onPasteFiles, onSelect, onOpenLink });
  const layer = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const sent = useRef(value);
  const composing = useRef(false);
  const pressing = useRef(false);
  const held = useRef(false);
  // On a page of many fields, what the editor has to tell the page, told once
  // the key is painted: the page's own drawing never delays a keystroke.
  const told = useRef<{ doc?: string; caret: number } | null>(null);
  const telling = useRef(false);
  // The last words told, which the page may draw after the writer has typed on.
  const heard = useRef<string | null>(null);
  const [tell] = useState(() => () => {
    const next = told.current;
    told.current = null;
    if (!next) return;
    if (next.doc === undefined) latest.current.onSelect?.(next.caret);
    else {
      heard.current = next.doc;
      latest.current.onChange(next.doc, next.caret);
    }
  });
  const tellSoon = () => {
    if (telling.current) return;
    telling.current = true;
    const after = () =>
      setTimeout(() => {
        telling.current = false;
        tell();
      }, 0);
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(after);
    else after();
  };

  useLayoutEffect(() => {
    latest.current = { value, onChange, onPasteFiles, onSelect, onOpenLink };
  });

  useEffect(() => {
    if (!editorModule) void loadEditor().catch(() => undefined);
  }, [editorModule]);

  // The editor takes the textarea's place once it has loaded, when no key can fall between them.
  const tryCreate = useRef(() => {});
  useLayoutEffect(() => {
    if (!editorModule) return;
    const area = textarea.current;
    const create = () => {
      if (swap.editor() || !mount.current) return;
      // Tried again when the composition or the press ends.
      held.current = composing.current || pressing.current;
      if (held.current) return;
      const doc = latest.current.value;
      const focused = area !== null && area.isConnected && document.activeElement === area;
      const backward = area?.selectionDirection === "backward";
      const live = editorModule.createEditor({
        parent: mount.current,
        doc,
        selection: area
          ? {
              anchor: storedOffset(doc, backward ? area.selectionEnd : area.selectionStart),
              head: storedOffset(doc, backward ? area.selectionStart : area.selectionEnd),
            }
          : undefined,
        id,
        label,
        labelledBy,
        placeholder,
        inPage: variant === "page",
        onPage: variant === "bare",
        uid,
        onChange(next, caret) {
          sent.current = next;
          if (!oneOfMany) return latest.current.onChange(next, caret);
          told.current = { doc: next, caret };
          tellSoon();
        },
        onSelect(caret) {
          if (!oneOfMany) return latest.current.onSelect?.(caret);
          told.current = { doc: told.current?.doc, caret };
          tellSoon();
        },
        onPasteFiles: (files) => latest.current.onPasteFiles?.(files),
        images,
        onOpenLink: (noteId, newTab) => latest.current.onOpenLink?.(noteId, newTab),
      });
      sent.current = doc;
      if (focused) live.view.focus();
      swap.set(live);
    };
    tryCreate.current = create;
    const inField = area !== null && document.activeElement === area;
    const leaveQueue = oneOfMany && !inField && root.current ? queueSwap(root.current, create) : (create(), () => {});
    return () => {
      // Words typed in the last frame reach the page before the editor goes.
      tell();
      leaveQueue();
      tryCreate.current = () => {};
      swap.editor()?.destroy();
      swap.set(null);
    };
    // The field's name, label, placeholder and images are fixed for its life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorModule, swap]);

  // A swap a press or a composition held back is tried again once it ends:
  // at once in the field with the cursor, otherwise in its turn.
  const retryHeld = useRef(() => {});
  useLayoutEffect(() => {
    retryHeld.current = () => {
      if (!held.current) return;
      if (oneOfMany && root.current && document.activeElement !== textarea.current) queueSwap(root.current, tryCreate.current);
      else tryCreate.current();
    };
  });

  // Not while a pointer is down anywhere: a selection in the textarea, or a
  // drawer being dragged shut, would be cut off by the swap's change of focus.
  useEffect(() => {
    const press = () => (pressing.current = true);
    const letGo = () => {
      if (!pressing.current) return;
      pressing.current = false;
      retryHeld.current();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", letGo);
    window.addEventListener("pointercancel", letGo);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", letGo);
      window.removeEventListener("pointercancel", letGo);
    };
  }, []);

  // Words the page puts in, such as a kept copy put back, reach the editor too;
  // words it heard from the editor, drawn after more keys, are not put back.
  useLayoutEffect(() => {
    if (!editor || value === sent.current || value === heard.current) return;
    sent.current = value;
    // The editor now holds these words, not the last it told the page: those can be put back later.
    heard.current = value;
    editor.setDoc(value);
  }, [editor, value]);

  // The page's marks reach the editor when they change.
  useLayoutEffect(() => {
    editor?.setMarks(marks);
  }, [editor, marks]);

  useLayoutEffect(() => {
    editor?.setLinks(links);
  }, [editor, links]);

  // The words as they read stand in for the plain text until the editor is here, unless the
  // writer starts on the plain text first, or the editor is not coming.
  const [plain, setPlain] = useState(false);
  const reading = preview !== undefined && !editor && !readyAtMount && !plain;
  useEffect(() => {
    if (preview === undefined || editorModule) return;
    const timer = setTimeout(() => setPlain(true), 4000);
    return () => clearTimeout(timer);
  }, [preview, editorModule]);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const live = swap.editor();
        if (live) live.view.focus();
        else textarea.current?.focus();
      },
      focusAt(offset) {
        const live = swap.editor();
        if (live) {
          live.view.dispatch({ selection: { anchor: Math.min(offset, live.view.state.doc.length) }, scrollIntoView: true });
          live.view.focus();
        } else if (textarea.current) {
          textarea.current.setSelectionRange(offset, offset);
          textarea.current.focus();
        }
      },
      hasFocus() {
        const live = swap.editor();
        return live ? live.view.hasFocus : document.activeElement === textarea.current;
      },
    }),
    [swap],
  );

  return (
    <div
      ref={root}
      data-slot="markdown-field"
      data-quiet={quiet}
      className={cn(fieldVariants({ variant }), className)}
      // Leaving the field, or a shortcut the page acts on, the page hears the last words first.
      onBlurCapture={() => tell()}
      onKeyDownCapture={(event) => {
        if (event.ctrlKey || event.metaKey) tell();
      }}
    >
      {editorModule && (
        <div
          ref={mount}
          className={cn(
            editor && "flex min-h-0 flex-1 flex-col",
            editor && variant === "sheet" && sheetEditor,
            editor && variant === "page" && pageEditor,
          )}
        />
      )}
      {!editor && !readyAtMount && backdrop && (
        <div ref={layer} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {backdrop()}
        </div>
      )}
      {reading && (
        <div
          data-slot="markdown-preview"
          aria-hidden="true"
          onPointerDown={() => {
            setPlain(true);
            requestAnimationFrame(() => textarea.current?.focus());
          }}
        >
          {preview}
        </div>
      )}
      {!editor && !readyAtMount && (
        <Textarea
          ref={textarea}
          id={id}
          aria-label={labelledBy ? undefined : label}
          aria-labelledby={labelledBy}
          value={value}
          onChange={(event) => onChange(event.target.value, event.target.selectionStart)}
          onSelect={(event) => onSelect?.(event.currentTarget.selectionStart)}
          onFocus={(event) => {
            onSelect?.(event.currentTarget.selectionStart);
            // The field the writer is in takes the editor now, not in its turn.
            if (oneOfMany) tryCreate.current();
          }}
          onScroll={(event) => {
            if (layer.current) layer.current.scrollTop = event.currentTarget.scrollTop;
          }}
          onPaste={(event) => {
            const files = imageFiles(event.clipboardData.files);
            if (!files.length || !onPasteFiles) return;
            event.preventDefault();
            onPasteFiles(files);
          }}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => {
            composing.current = false;
            retryHeld.current();
          }}
          placeholder={placeholder}
          spellCheck
          data-quiet={quiet}
          variant={variant}
          className={cn(variant === "page" && "relative min-h-24 resize-none", reading && "sr-only")}
          onKeyDown={reading ? () => setPlain(true) : undefined}
        />
      )}
      {editor && editorModule && <editorModule.EditorChrome editor={editor} uid={uid} phoneBar={phoneBar} />}
    </div>
  );
}
