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
  type Ref,
} from "react";

import { imageFiles } from "@/components/inbox/editable";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import type { LiveEditor } from "./live-editor";
import { loadEditor, loadedEditor, onEditorLoaded } from "./load";

/** What the page around a field can do with it, whether it is still the textarea or the editor. */
export type MarkdownFieldHandle = {
  focus(): void;
  hasFocus(): boolean;
};

type Variant = "bare" | "sheet" | "card";

const fieldVariants = cva("relative flex min-w-0 flex-col", {
  variants: {
    variant: {
      // A note's words on its page.
      bare: "",
      // A capture on its own page; quiet, it gives way to the card's link.
      card: "data-[quiet=true]:sr-only",
      // The inbox's capture: filling its drawer on a phone, tall in its dialog on a computer.
      sheet: "min-h-24 flex-1 md:max-h-[50vh] md:min-h-60",
    },
  },
});

// In the capture's drawer, Base UI pads the editor's scroller inline to clear a
// phone's keyboard, measuring while the drawer is still shrinking onto it. The
// drawer ends on the keyboard, so that room would only shrink the words.
// eslint-disable-next-line outtrue/no-important -- it overrides Base UI's inline style, which no class can
const sheetEditor = "[--field-pad:--spacing(1)] [&_.cm-scroller]:pb-0!";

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
  placeholder,
  variant,
  quiet,
  className,
  onPasteFiles,
  phoneBar = "fixed",
}: {
  ref?: Ref<MarkdownFieldHandle>;
  value: string;
  onChange(value: string): void;
  id?: string;
  label: string;
  placeholder?: string;
  variant: Variant;
  quiet?: boolean;
  className?: string;
  /** Images pasted into the field. */
  onPasteFiles?(files: File[]): void;
  /** On a phone, the toolbar sits over the keyboard (`fixed`), or at the field's foot where the field already does (`inline`). */
  phoneBar?: "fixed" | "inline";
}) {
  const uid = useId();
  const editorModule = useSyncExternalStore(onEditorLoaded, loadedEditor, () => null);
  // Ready when the field mounts: no textarea at all, the editor from the first
  // frame. Not while hydrating, where the page must match the server's textarea.
  const hydrating = useSyncExternalStore(noChange, () => false, () => true);
  const [readyAtMount] = useState(() => !hydrating && loadedEditor() !== null);
  const [swap] = useState(createSwap);
  const editor = useSyncExternalStore(swap.subscribe, swap.editor, swap.editor);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const latest = useRef({ value, onChange, onPasteFiles });
  const sent = useRef(value);
  const composing = useRef(false);
  const pressing = useRef(false);

  useLayoutEffect(() => {
    latest.current = { value, onChange, onPasteFiles };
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
      if (composing.current || pressing.current || swap.editor() || !mount.current) return;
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
        placeholder,
        uid,
        onChange(next) {
          sent.current = next;
          latest.current.onChange(next);
        },
        onPasteFiles: (files) => latest.current.onPasteFiles?.(files),
      });
      sent.current = doc;
      if (focused) live.view.focus();
      swap.set(live);
    };
    tryCreate.current = create;
    create();
    return () => {
      tryCreate.current = () => {};
      swap.editor()?.destroy();
      swap.set(null);
    };
    // The field's name, label and placeholder are fixed for its life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorModule, swap]);

  // Not while a pointer is down anywhere: a selection in the textarea, or a
  // drawer being dragged shut, would be cut off by the swap's change of focus.
  useEffect(() => {
    const press = () => (pressing.current = true);
    const letGo = () => {
      if (!pressing.current) return;
      pressing.current = false;
      tryCreate.current();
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

  // Words the page puts in, such as a kept copy put back, reach the editor too.
  useLayoutEffect(() => {
    if (!editor || value === sent.current) return;
    sent.current = value;
    editor.setDoc(value);
  }, [editor, value]);

  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const live = swap.editor();
        if (live) live.view.focus();
        else textarea.current?.focus();
      },
      hasFocus() {
        const live = swap.editor();
        return live ? live.view.hasFocus : document.activeElement === textarea.current;
      },
    }),
    [swap],
  );

  return (
    <div data-slot="markdown-field" data-quiet={quiet} className={cn(fieldVariants({ variant }), className)}>
      {editorModule && (
        <div
          ref={mount}
          className={cn(
            editor && "flex min-h-0 flex-1 flex-col",
            editor && variant === "sheet" && sheetEditor,
          )}
        />
      )}
      {!editor && !readyAtMount && (
        <Textarea
          ref={textarea}
          id={id}
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onPaste={(event) => {
            const files = imageFiles(event.clipboardData.files);
            if (!files.length || !onPasteFiles) return;
            event.preventDefault();
            onPasteFiles(files);
          }}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => {
            composing.current = false;
            tryCreate.current();
          }}
          placeholder={placeholder}
          spellCheck
          data-quiet={quiet}
          variant={variant}
        />
      )}
      {editor && editorModule && <editorModule.EditorChrome editor={editor} uid={uid} phoneBar={phoneBar} />}
    </div>
  );
}
