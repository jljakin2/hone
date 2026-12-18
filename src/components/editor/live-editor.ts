import { defaultKeymap, deleteCharBackward, historyKeymap } from "@codemirror/commands";
import { Annotation, EditorSelection, Prec, Transaction } from "@codemirror/state";
import { EditorView, keymap, placeholder as placeholderText, type KeyBinding } from "@codemirror/view";

import { imageFiles } from "@/components/inbox/editable";
import { isPhone } from "@/hooks/use-mobile";
import { continueMarkup } from "@/lib/editor/format";
import { editorState } from "@/lib/editor/setup";
import { closeSlash, matchingBlocks, moveSlash, pickBlock, slashIds, slashOf } from "@/lib/editor/slash";
import { registerTextHandle } from "@/lib/editor/text-handle";

import { tools } from "./editor-chrome";

/** A change the page made, such as a kept copy put back: not the writer's typing, so not handed back as theirs, and not undone. */
const fromPage = Annotation.define<boolean>();

function moveChoice(by: number) {
  return (view: EditorView) => {
    if (!slashOf(view.state)) return false;
    view.dispatch({ effects: moveSlash.of(by) });
    return true;
  };
}

function pickChoice(view: EditorView) {
  const slash = slashOf(view.state);
  if (!slash) return false;
  view.dispatch(pickBlock(view.state, matchingBlocks(slash.query)[slash.selected].kind));
  return true;
}

/** While the slash menu is open, the arrows choose, Enter or Tab picks, and Escape closes it without closing the capture. */
const slashKeys: KeyBinding[] = [
  { key: "ArrowDown", run: moveChoice(1) },
  { key: "ArrowUp", run: moveChoice(-1) },
  { key: "Enter", run: pickChoice },
  { key: "Tab", run: pickChoice },
  {
    key: "Escape",
    run: (view) => {
      if (!slashOf(view.state)) return false;
      view.dispatch({ effects: closeSlash.of(null) });
      return true;
    },
    stopPropagation: true,
  },
];

/** The toolbar's six, by the keys its tooltips show. */
const formatKeys: KeyBinding[] = tools.flat().map((tool) => ({ key: tool.key, run: tool.run, preventDefault: true }));

// Escape and Cmd or Ctrl+Enter belong to the capture, which they close; Enter
// is the editor's own; Mod-i is italic here.
const theirs = new Set(["Enter", "Escape", "Mod-Enter", "Mod-i"]);
const baseKeys: KeyBinding[] = [
  { key: "Enter", run: continueMarkup },
  ...historyKeymap,
  ...defaultKeymap.filter((binding) => !theirs.has(binding.key ?? "")),
];

const mono = "var(--font-geist-mono), ui-monospace, monospace";

/** The editor in the type of the page around it, with Markdown's parts drawn as Obsidian's live preview does. */
const theme = EditorView.theme({
  "&": { color: "inherit", backgroundColor: "transparent", flex: "1 1 auto", minHeight: "0" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "inherit", overflowX: "hidden" },
  // The field sets --field-pad: the padding falls inside the words' box, as a textarea's does.
  ".cm-content": { padding: "var(--field-pad, 0) 0", minHeight: "100%", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": { color: "var(--muted-foreground)" },
  ".cm-md-mark": { color: "var(--muted-foreground)" },
  ".cm-h1": { fontSize: "1.5em", fontWeight: "600", lineHeight: "1.4" },
  ".cm-h2": { fontSize: "1.25em", fontWeight: "600", lineHeight: "1.5" },
  ".cm-h3": { fontSize: "1.1em", fontWeight: "600" },
  ".cm-h4, .cm-h5, .cm-h6": { fontWeight: "600" },
  ".cm-strong": { fontWeight: "600" },
  ".cm-em": { fontStyle: "italic" },
  ".cm-strike": { textDecoration: "line-through" },
  ".cm-code": {
    fontFamily: mono,
    fontSize: "0.875em",
    backgroundColor: "var(--muted)",
    borderRadius: "calc(var(--radius) - 4px)",
    padding: "0.125em 0.25em",
  },
  ".cm-link": { textDecoration: "underline", textDecorationColor: "var(--muted-foreground)", textUnderlineOffset: "0.2em" },
  // A list item sits in by a step for each level, its marker in the margin
  // and its wrapped lines hanging under its words.
  ".cm-list-line": {
    paddingInlineStart: "calc(var(--list-depth) * 1.5em + var(--list-marker))",
    textIndent: "calc(-1 * var(--list-marker))",
  },
  ".cm-list-marker": { display: "inline-block", minWidth: "var(--list-marker)", textIndent: "0" },
  // A bullet sits 0.5em before the words, as a number's point and a task's box do.
  ".cm-bullet": { color: "var(--muted-foreground)", textAlign: "end", paddingInlineEnd: "0.5em" },
  ".cm-task-hit": { position: "relative", cursor: "pointer" },
  // On a phone, a 44px wide area round the box takes the tap; the box looks the same.
  "@media (max-width: 767px)": {
    // 44px wide, and no taller than its own row, so a tap on the line above or below is that line's.
    ".cm-task-hit::after": {
      content: '""',
      position: "absolute",
      insetInlineStart: "0.5em",
      top: "50%",
      width: "44px",
      height: "1lh",
      transform: "translate(-50%, -50%)",
    },
  },
  ".cm-list-number": { fontVariantNumeric: "tabular-nums" },
  ".cm-task": {
    accentColor: "var(--primary)",
    width: "1em",
    height: "1em",
    margin: "0",
    verticalAlign: "-0.125em",
    cursor: "pointer",
  },
  ".cm-task-done": { color: "var(--muted-foreground)", textDecoration: "line-through" },
  ".cm-quote": { borderInlineStart: "2px solid var(--border)", paddingInlineStart: "0.875em" },
  ".cm-codeblock": { fontFamily: mono, fontSize: "0.875em", backgroundColor: "var(--muted)", paddingInline: "0.75em" },
});

export type EditorOptions = {
  parent: HTMLElement;
  doc: string;
  selection?: { anchor: number; head: number };
  id?: string;
  label: string;
  placeholder?: string;
  /** Makes the ids of the slash menu's rows unique to this field. */
  uid: string;
  onChange(doc: string): void;
  /** Images pasted into the field, which a capture keeps beside its words. */
  onPasteFiles?(files: File[]): void;
};

/** The editor in a field, and what the toolbar and the slash menu read of it. */
export type LiveEditor = {
  view: EditorView;
  /** Called whenever what the toolbar and the menu show may have changed. */
  subscribe(listener: () => void): () => void;
  /** Changes whenever `subscribe`'s listeners are called. */
  version(): number;
  /** Whether a mouse is still selecting, so the toolbar waits for it to let go. */
  selecting(): boolean;
  /** Puts the page's own words in, such as a kept copy, without counting them as typed. */
  setDoc(doc: string): void;
  destroy(): void;
};

/**
 * The Markdown editor: CodeMirror over the note's plain text, which stays the
 * text as stored, every byte, with the live preview drawn over it.
 */
export function createEditor(options: EditorOptions): LiveEditor {
  const listeners = new Set<() => void>();
  let version = 0;
  let selecting = false;
  const notify = () => {
    version++;
    for (const listener of listeners) listener();
  };
  const ids = slashIds(options.uid);
  const length = options.doc.length;
  const clamp = (pos: number) => Math.max(0, Math.min(length, pos));
  const selection = options.selection
    ? EditorSelection.single(clamp(options.selection.anchor), clamp(options.selection.head))
    : undefined;

  const state = editorState({
    doc: options.doc,
    selection,
    extensions: [
      Prec.highest(keymap.of(slashKeys)),
      Prec.high(keymap.of(formatKeys)),
      keymap.of(baseKeys),
      EditorView.lineWrapping,
      options.placeholder ? placeholderText(options.placeholder) : [],
      theme,
      EditorView.contentAttributes.of({
        ...(options.id ? { id: options.id } : {}),
        "aria-label": options.label,
        "aria-multiline": "true",
        spellcheck: "true",
        autocorrect: "on",
        autocapitalize: "sentences",
      }),
      // While the slash menu is open on a computer, the field points at the chosen row.
      EditorView.contentAttributes.of((view) => {
        const slash = slashOf(view.state);
        if (!slash || isPhone()) return null;
        return {
          "aria-controls": ids.list,
          "aria-activedescendant": ids.option(matchingBlocks(slash.query)[slash.selected].kind),
        };
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !update.transactions.some((tr) => tr.annotation(fromPage))) {
          options.onChange(update.state.doc.toString());
        }
        if (update.transactions.length || update.focusChanged) notify();
      }),
      EditorView.domEventHandlers({
        paste(event) {
          const files = imageFiles(event.clipboardData?.files);
          if (!files.length || !options.onPasteFiles) return false;
          event.preventDefault();
          options.onPasteFiles(files);
          return true;
        },
        // An image is never read in as text: the capture takes it as an image, and a note's words are left alone.
        drop(event) {
          if (!imageFiles(event.dataTransfer?.files).length) return false;
          event.preventDefault();
          return true;
        },
        mousedown(event) {
          if (event.button === 0) selecting = true;
          return false;
        },
      }),
    ],
  });

  const view = new EditorView({ state, parent: options.parent });
  const letGo = () => {
    if (!selecting) return;
    selecting = false;
    notify();
  };
  window.addEventListener("mouseup", letGo);
  const unregister = registerTextHandle(view.contentDOM, {
    insert(text) {
      view.dispatch({ ...view.state.replaceSelection(text), userEvent: "input.type", scrollIntoView: true });
    },
    deleteBackward() {
      deleteCharBackward(view);
    },
  });

  return {
    view,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
    selecting: () => selecting,
    setDoc(doc) {
      if (doc === view.state.doc.toString()) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: doc },
        annotations: [fromPage.of(true), Transaction.addToHistory.of(false)],
      });
    },
    destroy() {
      window.removeEventListener("mouseup", letGo);
      unregister();
      view.destroy();
    },
  };
}

export { EditorChrome } from "./editor-chrome";
