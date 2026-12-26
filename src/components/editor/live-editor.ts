import { defaultKeymap, deleteCharBackward, historyKeymap, indentLess, indentMore } from "@codemirror/commands";
import { Annotation, EditorSelection, Prec, StateEffect, StateField, Transaction } from "@codemirror/state";
import { Decoration, EditorView, keymap, placeholder as placeholderText, type DecorationSet, type KeyBinding } from "@codemirror/view";

import { isMac } from "@/components/command-menu/keys";
import { imageFiles } from "@/components/inbox/editable";
import { isPhone } from "@/hooks/use-mobile";
import { embeddedImages, type EmbedSource } from "@/lib/editor/embeds";
import { continueMarkup, linkKey, onListLines, toggleBlock, toggleInline, type StateCommand } from "@/lib/editor/format";
import { lineKeys as lineKindKeys, noteKeys } from "@/lib/editor/keys";
import { noteLinkAt, noteLinks, setNoteLinks, type NoteLinks } from "@/lib/editor/live-preview";
import { editorState } from "@/lib/editor/setup";
import { closeSlash, matchingBlocks, moveSlash, pickBlock, slashIds, slashOf } from "@/lib/editor/slash";
import { registerTextHandle } from "@/lib/editor/text-handle";

import { pinnedFoot, tools } from "./editor-chrome";

/** A span the page marks over the words, such as the sentence the cursor is in. Only how it looks changes. */
export type FieldMark = { from: number; to: number; className: string; attributes?: Record<string, string> };

const setMarks = StateEffect.define<FieldMark[]>();

const markKey = (mark: FieldMark) => `${mark.from} ${mark.to} ${mark.className} ${JSON.stringify(mark.attributes ?? {})}`;

/**
 * The page's marks, moved with the words as they are typed until the page
 * sends them again. A mark grows with words typed at its end, as a sentence
 * does, so while the writer types in a sentence the marks the page sends are
 * those already drawn and nothing is drawn again.
 */
const pageMarks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(setMarks)) continue;
      const length = tr.state.doc.length;
      const ranges = effect.value
        .map((mark) => ({ ...mark, from: Math.max(0, mark.from), to: Math.min(length, mark.to) }))
        .filter((mark) => mark.to > mark.from)
        .map((mark) =>
          Decoration.mark({ class: mark.className, attributes: mark.attributes, inclusiveEnd: true }).range(mark.from, mark.to),
        );
      return Decoration.set(ranges, true);
    }
    return tr.docChanged ? value.map(tr.changes) : value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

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

/**
 * The toolbar's keys, as its tooltips show them, and Notion's for strikethrough
 * and code. Cmd or Ctrl+K with nothing to link opens the command menu instead.
 * The heading's Cmd or Ctrl+Alt+2 is one of the line's keys below.
 */
const formatKeys: KeyBinding[] = [
  ...tools
    .flat()
    .filter((tool) => tool.format !== "heading")
    .map((tool) =>
      tool.format === "link" ? { key: tool.key, run: linkKey } : { key: tool.key, run: tool.run, preventDefault: true },
    ),
  { key: noteKeys.strike.keys, run: toggleInline("~~"), preventDefault: true },
  { key: noteKeys.code.keys, run: toggleInline("`"), preventDefault: true },
];

/** Notion's Cmd or Ctrl+Alt and a number: the line becomes text, a heading, a to-do, a bullet, a number or code. */
const lineKinds = new Map<string, StateCommand>(
  lineKindKeys.map((line) => [`Digit${line.digit}`, toggleBlock(line.kind, line.level)]),
);

/**
 * Read by the key's place: on a Mac, Option changes the character a key types,
 * and some layouts type the numbers with Shift. Elsewhere Ctrl+Alt is AltGr on
 * some layouts, so there only a key that still types its number counts, and
 * the character AltGr makes stays the writer's.
 */
const lineKeys: KeyBinding = {
  any(view, event) {
    const run = lineKinds.get(event.code);
    if (!run || !event.altKey || event.shiftKey) return false;
    const held = isMac() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey && /^\d$/.test(event.key);
    return held && run(view);
  },
};

// Escape and Cmd or Ctrl+Enter belong to the capture, which they close; Enter
// is the editor's own; Mod-i is italic here; Cmd or Ctrl+[ and ] go back and
// forward, from anywhere in the app.
const theirs = new Set(["Enter", "Escape", "Mod-Enter", "Mod-i", "Mod-[", "Mod-]"]);
const baseKeys: KeyBinding[] = [
  { key: "Enter", run: continueMarkup },
  { key: noteKeys.indent.keys, run: onListLines(indentMore) },
  { key: noteKeys.outdent.keys, run: onListLines(indentLess, { outdent: true }) },
  ...historyKeymap,
  ...defaultKeymap.filter((binding) => !theirs.has(binding.key ?? "")),
];

/**
 * How far to scroll the page so the cursor sits inside the room left to it,
 * 5px clear of either edge (`foot` asks for more at the bottom). With no room for it between the two, staying
 * above the bottom (the keyboard and its bar) wins.
 */
export function caretScroll(caret: { top: number; bottom: number }, room: { top: number; bottom: number }, margin = 5, foot = margin): number {
  if (caret.bottom > room.bottom - foot) return caret.bottom - room.bottom + foot;
  if (caret.top < room.top + margin) return caret.top - room.top - margin;
  return 0;
}

/**
 * A paragraph of the essay is one long line. CodeMirror, with a phone's
 * keyboard up, also scrolls that whole line into view, which pins its top
 * and leaves the cursor under the keyboard; so the page scrolls the cursor
 * itself, into the room under the pinned header and above the keyboard's bar.
 */
const pageScroll = EditorView.scrollHandler.of((view, range) => {
  // Read from the page: the editor's own coordinates cannot be read while it scrolls.
  const { node, offset } = view.domAtPos(range.head);
  const at = document.createRange();
  at.setStart(node, offset);
  const rects = at.getClientRects();
  const caret = rects[rects.length - 1];
  if (!caret?.height) return false;
  const visible = window.visualViewport;
  const top = visible?.offsetTop ?? 0;
  const bar = view.dom.closest('[data-slot="markdown-field"]')?.querySelector('[role="toolbar"][data-placement="fixed"]');
  const room = {
    top: Math.max(top, pinnedFoot(view.dom.ownerDocument)),
    bottom: Math.min(top + (visible?.height ?? window.innerHeight), bar?.getBoundingClientRect().top ?? Infinity),
  };
  // Under a finger, with nothing of the editor's riding the keyboard, the line being typed keeps a line and a half clear of it.
  const foot = !bar && window.matchMedia("(pointer: coarse)").matches ? 44 : 5;
  window.scrollBy(0, caretScroll(caret, room, 5, foot));
  return true;
});

const mono = "var(--font-geist-mono), ui-monospace, monospace";

/** The editor in the type of the page around it, with Markdown's parts drawn as Obsidian's live preview does. */
const theme = EditorView.theme({
  "&": { color: "inherit", backgroundColor: "transparent", flex: "1 1 auto", minHeight: "0" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "inherit", lineHeight: "inherit", overflowX: "hidden" },
  // The field sets --field-pad: the padding falls inside the words' box, as a textarea's does.
  ".cm-content": {
    padding: "var(--field-pad, 0) var(--field-pad-inline, 0)",
    minHeight: "100%",
    caretColor: "var(--foreground)",
  },
  ".cm-line": { padding: "0" },
  ".cm-placeholder": { color: "var(--muted-foreground)" },
  ".cm-md-mark": { color: "var(--muted-foreground)" },
  // A heading in the words ranks well under the page's title: a little larger than the text, then the
  // text's size, then smaller. It sits close over what it heads and well clear of what came before,
  // whether or not the writer left a blank line there.
  ".cm-h1": { fontSize: "1.15em", fontWeight: "650", lineHeight: "1.35", letterSpacing: "-0.01em" },
  ".cm-h2": { fontSize: "1em", fontWeight: "650", lineHeight: "1.5" },
  ".cm-h3": { fontSize: "0.875em", fontWeight: "600", lineHeight: "1.6", color: "var(--muted-foreground)" },
  ".cm-h4, .cm-h5, .cm-h6": { fontSize: "0.875em", fontWeight: "500", color: "var(--muted-foreground)" },
  ".cm-h1, .cm-h2, .cm-h3": { paddingTop: "1.4em", paddingBottom: "0.35em" },
  ".cm-line:has(> br:only-child) + .cm-h1, .cm-line:has(> br:only-child) + .cm-h2, .cm-line:has(> br:only-child) + .cm-h3": {
    paddingTop: "0",
  },
  ".cm-h1:first-child, .cm-h2:first-child, .cm-h3:first-child": { paddingTop: "0" },
  // The #s of the heading the cursor is on hang in the margin, small, so the heading's words stay where they were.
  ".cm-h-mark": {
    display: "inline-block",
    width: "calc(var(--mark) * 0.5em)",
    marginInlineStart: "calc(var(--mark) * -0.5em)",
    fontSize: "0.75em",
    fontWeight: "400",
    letterSpacing: "0",
    whiteSpace: "pre",
    textAlign: "end",
    verticalAlign: "0.1em",
  },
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
  // A link to another of the writer's notes: its words, quietly underlined. One that names no note is dashed and greyer, and is only text.
  ".cm-wikilink": {
    textDecoration: "underline",
    textDecorationColor: "color-mix(in oklab, var(--muted-foreground) 55%, transparent)",
    textDecorationThickness: "from-font",
    textUnderlineOffset: "0.2em",
  },
  ".cm-wikilink[data-note-id]": { cursor: "pointer" },
  ".cm-wikilink[data-note-id]:hover": { textDecorationColor: "var(--foreground)" },
  ".cm-wikilink-missing": { color: "var(--muted-foreground)", textDecorationStyle: "dashed" },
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
  // In a paragraph of the essay a heading ranks under the point's own, which is
  // the small type: smaller and lighter, with room above it as Tana's do.
  "&.cm-in-page .cm-h1, &.cm-in-page .cm-h2, &.cm-in-page .cm-h3, &.cm-in-page .cm-h4, &.cm-in-page .cm-h5, &.cm-in-page .cm-h6": {
    fontSize: "var(--text-xs)",
    fontWeight: "500",
    letterSpacing: "0.025em",
    color: "var(--muted-foreground)",
    paddingTop: "calc(var(--spacing) * 3)",
  },
  "&.cm-in-page .cm-line:first-child": { paddingTop: "0" },
  // On a note's own page the #s of the heading being typed hang in the page's margin, outside the words' box.
  "&.cm-on-page .cm-scroller": { overflowX: "visible" },
  ".cm-quote": { borderInlineStart: "2px solid var(--border)", paddingInlineStart: "0.875em" },
  // A fence's marks away from the cursor: there, taking their room, and not seen.
  ".cm-fence-away": { visibility: "hidden" },
  // The space between two paragraphs: an empty line at about half its height.
  ".cm-line.cm-gap": { lineHeight: "0.9" },
  ".cm-codeblock": { fontFamily: mono, fontSize: "0.875em", backgroundColor: "var(--muted)", paddingInline: "0.75em" },
});

export type EditorOptions = {
  parent: HTMLElement;
  doc: string;
  selection?: { anchor: number; head: number };
  id?: string;
  /** The field's name, or the id of what names it. */
  label?: string;
  labelledBy?: string;
  placeholder?: string;
  /** A paragraph of the essay, under its point's heading. */
  inPage?: boolean;
  /** The words of a note on its own page, with the page's margin either side of them. */
  onPage?: boolean;
  /** Makes the ids of the slash menu's rows unique to this field. */
  uid: string;
  /** The words as typed, and where the cursor is in them. */
  onChange(doc: string, caret: number): void;
  /** Where the cursor is, when it moves or the field takes focus. */
  onSelect?(caret: number): void;
  /** Images pasted into the field, which a capture keeps beside its words. */
  onPasteFiles?(files: File[]): void;
  /** Where the images the words embed are found, to show them in place. */
  images?: EmbedSource;
  /** A link to another note was pressed: open it, in a new tab if asked. */
  onOpenLink?(noteId: string, newTab: boolean): void;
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
  /** Draws the page's marks over the words, in place of the ones before. */
  setMarks(marks: FieldMark[]): void;
  /** Says which notes the words' wikilinks name, so each is drawn as a link to its note or as one that names none. */
  setLinks(links: NoteLinks | null): void;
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
      Prec.high(keymap.of([...formatKeys, lineKeys])),
      options.onOpenLink
        ? Prec.high(
            keymap.of([
              {
                // With the cursor in a link to another note: opens that note. Anywhere else the key is not taken.
                key: noteKeys.openLink.keys,
                run(view) {
                  const link = noteLinkAt(view.state, view.state.selection.main.head);
                  const note = link ? view.state.field(noteLinks)?.[link.key] : null;
                  if (!link) return false;
                  if (note) options.onOpenLink?.(note, false);
                  return true;
                },
              },
            ]),
          )
        : [],
      keymap.of(baseKeys),
      EditorView.lineWrapping,
      options.placeholder ? placeholderText(options.placeholder) : [],
      theme,
      options.inPage ? [EditorView.editorAttributes.of({ class: "cm-in-page" }), pageScroll] : [],
      options.onPage ? EditorView.editorAttributes.of({ class: "cm-on-page" }) : [],
      pageMarks,
      options.images ? embeddedImages(options.images) : [],
      // What covers the words: a header pinned over the page, and the phone's toolbar over the keyboard.
      EditorView.coveredMargins.of((view) => {
        const top = pinnedFoot(view.dom.ownerDocument);
        const bar = view.dom.closest('[data-slot="markdown-field"]')?.querySelector('[role="toolbar"][data-placement="fixed"]');
        if (!top && !bar) return null;
        return { top: top || undefined, bottom: bar?.getBoundingClientRect().top, elt: view.dom };
      }),
      EditorView.contentAttributes.of({
        ...(options.id ? { id: options.id } : {}),
        ...(options.labelledBy ? { "aria-labelledby": options.labelledBy } : { "aria-label": options.label ?? "" }),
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
        const caret = update.state.selection.main.head;
        if (update.docChanged && !update.transactions.some((tr) => tr.annotation(fromPage))) {
          options.onChange(update.state.doc.toString(), caret);
        } else if (update.selectionSet || (update.focusChanged && update.view.hasFocus)) {
          options.onSelect?.(caret);
        }
        // The toolbar and the slash menu read the focus, a selection and the menu: typing at a cursor changes none of them.
        const { startState, state } = update;
        if (
          update.focusChanged ||
          !state.selection.main.empty ||
          !startState.selection.main.empty ||
          slashOf(state) !== slashOf(startState)
        ) {
          notify();
        }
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
          // A link to a note opens it. With the cursor already in the link it is text being put right, and has no note to open.
          const link = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-note-id]") : null;
          if (link?.dataset.noteId && event.button === 0 && !event.shiftKey && !event.altKey && options.onOpenLink) {
            event.preventDefault();
            options.onOpenLink(link.dataset.noteId, event.metaKey || event.ctrlKey);
            return true;
          }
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
    setMarks(marks) {
      const drawn: string[] = [];
      view.state.field(pageMarks).between(0, view.state.doc.length, (from, to, value) => {
        const spec = value.spec as { class: string; attributes?: Record<string, string> };
        drawn.push(markKey({ from, to, className: spec.class, attributes: spec.attributes }));
      });
      const next = marks.map(markKey);
      if (drawn.length === next.length && drawn.sort().join("\n") === next.sort().join("\n")) return;
      view.dispatch({ effects: setMarks.of(marks) });
    },
    setLinks(links) {
      if (view.state.field(noteLinks) !== links) view.dispatch({ effects: setNoteLinks.of(links) });
    },
    destroy() {
      window.removeEventListener("mouseup", letGo);
      unregister();
      view.destroy();
    },
  };
}

export { EditorChrome } from "./editor-chrome";
export { Formatted } from "./formatted";
