import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, Prec, RangeSet, RangeValue, StateEffect, StateField, type Extension, type Range } from "@codemirror/state";
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type KeyBinding, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

import { linkKey, wikilink } from "@/lib/notes/wikilinks";

import { toggleTaskAt } from "./format";

/** A list's dash and the space after it, drawn as a bullet in the item's margin. */
class BulletWidget extends WidgetType {
  readonly mark = "• ";
  eq() {
    return true;
  }
  toDOM() {
    const bullet = document.createElement("span");
    bullet.className = "cm-list-marker cm-bullet";
    bullet.textContent = "•";
    return bullet;
  }
}

/**
 * A task's `- [ ] `, drawn as a box the writer can tick, named by the task's
 * words. Ticking it writes the `x`. Its margin, and on a phone a 44px area
 * round it, take the tap.
 */
class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly label: string,
  ) {
    super();
  }
  get mark() {
    return this.checked ? "☑ " : "☐ ";
  }
  eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.label === this.label;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement("span");
    wrap.className = "cm-list-marker cm-task-hit";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.checked;
    box.className = "cm-task";
    box.tabIndex = -1;
    box.setAttribute("aria-label", this.label);
    wrap.append(box);
    // The cursor stays where the writer was typing.
    wrap.addEventListener("mousedown", (event) => event.preventDefault());
    wrap.addEventListener("click", (event) => {
      event.preventDefault();
      const tick = toggleTaskAt(view.state, view.posAtDOM(wrap));
      if (tick) view.dispatch(tick);
    });
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

const hidden = Decoration.replace({});
const bullet = Decoration.replace({ widget: new BulletWidget() });
const box = (checked: boolean, label: string) => Decoration.replace({ widget: new CheckboxWidget(checked, label) });
const spans = new Map<string, Decoration>();
const span = (cls: string) => spans.get(cls) ?? spans.set(cls, Decoration.mark({ class: cls })).get(cls)!;
const lines = new Map<string, Decoration>();
const line = (cls: string) => lines.get(cls) ?? lines.set(cls, Decoration.line({ class: cls })).get(cls)!;
const listLines = new Map<string, Decoration>();
/** A list item's line: set in by its depth, its wrapped lines hanging under its words. */
const listLine = (depth: number, marker: string) => {
  const style = `--list-depth: ${depth}; --list-marker: ${marker}`;
  return listLines.get(style) ?? listLines.set(style, Decoration.line({ class: "cm-list-line", attributes: { style } })).get(style)!;
};

const headMarks = new Map<number, Decoration>();
/** A heading's `#`s while the cursor is on its line: hung in the margin, so showing them moves no word. */
const headMark = (length: number) =>
  headMarks.get(length) ??
  headMarks.set(length, Decoration.mark({ class: "cm-md-mark cm-h-mark", attributes: { style: `--mark: ${length}` } })).get(length)!;

/** Which note each wikilink's target names, by `linkKey`; null for one that names none. A key not in it is not known yet. */
export type NoteLinks = Readonly<Record<string, string | null>>;
export const setNoteLinks = StateEffect.define<NoteLinks | null>();
/** Null where the page has not said which notes there are: a wikilink is then drawn as a link and leads nowhere. */
export const noteLinks = StateField.define<NoteLinks | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setNoteLinks)) value = effect.value;
    return value;
  },
});

const inCode = new Set(["InlineCode", "FencedCode", "CodeBlock", "CodeText"]);

/** A link to another note in the text: where it is, where the words it reads as start, and which note it names. */
export type NoteLink = { from: number; to: number; shownFrom: number; key: string };

/** The links to other notes on one line, outside code. */
function noteLinksOn(state: EditorState, number: number): NoteLink[] {
  const at = state.doc.line(number);
  if (!at.text.includes("[[")) return [];
  const tree = syntaxTree(state);
  const found: NoteLink[] = [];
  for (const match of at.text.matchAll(wikilink)) {
    const from = at.from + match.index;
    let code = false;
    for (let node: SyntaxNode | null = tree.resolveInner(from + 1, 1); node && !code; node = node.parent) code = inCode.has(node.name);
    if (code) continue;
    const [whole, target, alias] = match;
    // The words after the bar, or the note's name without the folders before it.
    const shownFrom = alias ? from + 2 + target.length + 1 : from + 2 + target.lastIndexOf("/") + 1;
    found.push({ from, to: from + whole.length, shownFrom, key: linkKey(target) });
  }
  return found;
}

/** The link to another note the cursor is in or beside, if any. */
export function noteLinkAt(state: EditorState, pos: number): NoteLink | null {
  return noteLinksOn(state, state.doc.lineAt(pos).number).find((link) => link.from <= pos && pos <= link.to) ?? null;
}

/** Shows the link that starts here as typed, brackets and all, before a key takes anything from it. */
const showLinkAsTyped = StateEffect.define<number>();

/**
 * The link being put right: where it starts. A link reads as its words, with
 * the cursor in it too, so walking through a line moves nothing. It shows as
 * typed, brackets and all, only once the writer changes something inside it,
 * or presses Backspace just after it or Delete just before it, and until the
 * cursor leaves it.
 */
export const linkBeingTyped = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    if (value !== null && tr.docChanged) value = tr.changes.mapPos(value, 1);
    for (const effect of tr.effects) if (effect.is(showLinkAsTyped)) value = effect.value;
    const head = tr.state.selection.main.head;
    // Between two links that touch, the one already shown as typed is the one the cursor is in.
    const link = noteLinksOn(tr.state, tr.state.doc.lineAt(head).number).find((one) => one.from === value && one.from <= head && head <= one.to) ?? noteLinkAt(tr.state, head);
    if (!link) return null;
    let inside = false;
    if (tr.docChanged) tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => (inside ||= fromB < link.to && toB > link.from));
    if (inside) return link.from;
    return value === link.from ? value : null;
  },
});

class Skipped extends RangeValue {}
const skipped = new Skipped();

/** The brackets and names the preview hides in the links on screen: the cursor steps over each as one. */
function hiddenInLinks(view: EditorView): RangeSet<RangeValue> {
  const { state } = view;
  const typed = state.field(linkBeingTyped);
  const out: Range<RangeValue>[] = [];
  const first = state.doc.lineAt(view.viewport.from).number;
  const last = state.doc.lineAt(view.viewport.to).number;
  for (let number = first; number <= last; number++) {
    for (const link of noteLinksOn(state, number)) {
      if (link.from === typed || link.to - 2 <= link.shownFrom) continue;
      out.push(skipped.range(link.from, link.shownFrom), skipped.range(link.to - 2, link.to));
    }
  }
  return RangeSet.of(out, true);
}

/** A link drawn as its words, with words to step into. */
const readsAsWords = (state: EditorState, link: NoteLink | undefined): link is NoteLink =>
  !!link && link.from !== state.field(linkBeingTyped) && link.to - 2 > link.shownFrom;

/**
 * Hidden brackets take no room, so the place before them and the place after
 * look the same. The cursor never rests on the inner one, however it got
 * there (Home, End, an arrow, a click): at either end of a link it is outside
 * it, so words typed before or after a link are not written into it.
 */
const restOutsideLinks = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || tr.selection.ranges.length > 1 || !tr.selection.main.empty) return tr;
  const { head } = tr.selection.main;
  const link = noteLinksOn(tr.startState, tr.startState.doc.lineAt(head).number).find(
    (one) => readsAsWords(tr.startState, one) && (head === one.shownFrom || head === one.to - 2 || (head > one.from && head < one.shownFrom) || head === one.to - 1),
  );
  if (!link) return tr;
  const out = head <= link.shownFrom ? link.from : link.to;
  return [tr, { selection: EditorSelection.cursor(out), sequential: true }];
});

/** The one cursor, when nothing is selected. */
const caret = (state: EditorState) => (state.selection.ranges.length === 1 && state.selection.main.empty ? state.selection.main.head : null);
const linksAt = (state: EditorState, pos: number) => noteLinksOn(state, state.doc.lineAt(pos).number).filter((link) => readsAsWords(state, link));

/**
 * At a link's edge the arrow that goes into it crosses the hidden brackets
 * and the first letter in one press, so no press is lost; Backspace just
 * after a link, and Delete just before one, would take a bracket the writer
 * cannot see, so they show the link as typed first and take nothing.
 */
export const linkEdgeKeys: KeyBinding[] = [
  {
    key: "ArrowRight",
    run(view) {
      const head = caret(view.state);
      const link = head === null ? undefined : linksAt(view.state, head).find((one) => one.from === head);
      if (!link) return false;
      view.dispatch({ selection: EditorSelection.cursor(link.shownFrom + 1 === link.to - 2 ? link.to : link.shownFrom + 1), scrollIntoView: true });
      return true;
    },
  },
  {
    key: "ArrowLeft",
    run(view) {
      const head = caret(view.state);
      const link = head === null ? undefined : linksAt(view.state, head).find((one) => one.to === head);
      if (!link) return false;
      view.dispatch({ selection: EditorSelection.cursor(link.to - 3 === link.shownFrom ? link.from : link.to - 3), scrollIntoView: true });
      return true;
    },
  },
  {
    key: "Backspace",
    run(view) {
      const head = caret(view.state);
      const link = head === null ? undefined : linksAt(view.state, head).find((one) => one.to === head);
      if (!link) return false;
      view.dispatch({ effects: showLinkAsTyped.of(link.from) });
      return true;
    },
  },
  {
    key: "Delete",
    run(view) {
      const head = caret(view.state);
      const link = head === null ? undefined : linksAt(view.state, head).find((one) => one.from === head);
      if (!link) return false;
      view.dispatch({ effects: showLinkAsTyped.of(link.from) });
      return true;
    },
  },
];

const inline: Record<string, [cls: string, mark: string]> = {
  Emphasis: ["cm-em", "EmphasisMark"],
  StrongEmphasis: ["cm-strong", "EmphasisMark"],
  Strikethrough: ["cm-strike", "StrikethroughMark"],
  InlineCode: ["cm-code", "CodeMark"],
};

/**
 * How the note looks as Markdown is read, Obsidian's live preview: headings
 * at their size, emphasis, links, bullets, tickable tasks, quotes and code,
 * with their marks hidden. A heading's or a quote's marks show again while
 * the cursor is on its line; a span's, a link's or a list's while the cursor
 * is in it. Away from the editor, every mark is hidden. Only how it looks
 * changes: the text is the writer's, as typed.
 *
 * Only the lines from `shown.from` to `shown.to` are drawn: a note can hold
 * 500,000 characters, and drawing all of them on every key is too slow.
 */
export function previewDecorations(
  state: EditorState,
  focused: boolean,
  shown: { from: number; to: number } = { from: 0, to: state.doc.length },
): DecorationSet {
  const { doc } = state;
  const first = doc.lineAt(shown.from);
  const last = doc.lineAt(shown.to);
  const tree = ensureSyntaxTree(state, last.to, 50) ?? syntaxTree(state);
  const ranges = state.selection.ranges;
  const touches = (from: number, to: number) => focused && ranges.some((range) => range.from <= to && range.to >= from);
  const onLine = (pos: number) => {
    const at = doc.lineAt(pos);
    return touches(at.from, at.to);
  };
  const out: Range<Decoration>[] = [];
  // Line by line: the editor draws only what is on screen, and refuses to hide a line break that way.
  const hide = (from: number, to: number) => {
    for (let at = from; at < to; ) {
      const end = Math.min(to, doc.lineAt(at).to);
      if (end > at) out.push(hidden.range(at, end));
      at = end + 1;
    }
  };
  const mark = (from: number, to: number, cls: string) => to > from && out.push(span(cls).range(from, to));
  const muted = (node: SyntaxNode) => mark(node.from, node.to, "cm-md-mark");
  const lineClass = (from: number, to: number, cls: string) => {
    to = Math.min(to, last.to);
    for (let at = doc.lineAt(Math.max(from, first.from)); ; at = doc.line(at.number + 1)) {
      out.push(line(cls).range(at.from));
      if (at.to >= to || at.number === doc.lines) break;
    }
  };
  // A block's mark is hidden with the space that follows it.
  const hideMark = (node: SyntaxNode) => {
    const next = doc.sliceString(node.to, node.to + 1);
    const before = doc.sliceString(node.from - 1, node.from);
    if (next === " " || next === "\t") hide(node.from, node.to + 1);
    else if (node.from > doc.lineAt(node.from).from && (before === " " || before === "\t")) hide(node.from - 1, node.to);
    else hide(node.from, node.to);
  };

  // Lines of a code block, where an empty line is a line of code.
  const coded = new Set<number>();
  tree.iterate({
    from: first.from,
    to: last.to,
    enter(ref) {
      const node = ref.node;
      const heading = /^(ATX|Setext)Heading(\d)$/.exec(node.name);
      if (heading) {
        out.push(line(`cm-h${heading[2]}`).range(doc.lineAt(node.from).from));
        for (const headerMark of node.getChildren("HeaderMark")) {
          if (heading[1] === "Setext") muted(headerMark);
          else if (!onLine(headerMark.from)) hideMark(headerMark);
          else if (doc.sliceString(headerMark.to, headerMark.to + 1) === " ") {
            out.push(headMark(headerMark.to + 1 - headerMark.from).range(headerMark.from, headerMark.to + 1));
          } else muted(headerMark);
        }
        return;
      }
      if (node.name in inline) {
        const [cls, markName] = inline[node.name];
        mark(node.from, node.to, cls);
        const active = touches(node.from, node.to);
        for (const child of node.getChildren(markName)) {
          if (active) muted(child);
          else hide(child.from, child.to);
        }
        return node.name === "InlineCode" ? false : undefined;
      }
      switch (node.name) {
        case "Link": {
          const marks = node.getChildren("LinkMark");
          const url = node.getChild("URL");
          // Only an inline link has an address to hide; wikilinks and references stay as typed.
          if (!url || marks.length < 3) return;
          if (touches(node.from, node.to)) {
            for (const child of [...marks, url]) muted(child);
            return;
          }
          hide(marks[0].from, marks[0].to);
          mark(marks[0].to, marks[1].from, "cm-link");
          hide(marks[1].from, node.to);
          return;
        }
        case "ListMark": {
          const item = node.parent;
          const task = item?.getChild("Task")?.getChild("TaskMarker");
          const ordered = item?.parent?.name === "OrderedList";
          const start = doc.lineAt(node.from);
          let depth = -1;
          for (let list = item?.parent ?? null; list; list = list.parent) {
            if (list.name === "BulletList" || list.name === "OrderedList") depth++;
          }
          // A number's digits, its point and the same 0.5em gap a bullet has before the words.
          const markerWidth = ordered ? `calc(${node.to - node.from - 1}ch + 0.65em)` : "1.5em";
          out.push(listLine(Math.max(0, depth), markerWidth).range(start.from));
          if (!doc.sliceString(start.from, node.from).trim()) hide(start.from, node.from);
          // The mark with the space after it, which the marker's margin stands for.
          const spaced = (to: number) => (/[ \t]/.test(doc.sliceString(to, to + 1)) ? to + 1 : to);
          if (ordered) mark(node.from, spaced(node.to), "cm-list-marker cm-list-number");
          if (task) {
            const checked = /x/i.test(doc.sliceString(task.from, task.to));
            const from = ordered ? task.from : node.from;
            if (touches(from, task.to)) {
              muted(task);
              if (!ordered) mark(node.from, spaced(node.to), "cm-list-marker cm-md-mark");
            } else {
              const words = doc.sliceString(spaced(task.to), doc.lineAt(task.to).to).trim();
              out.push(box(checked, words || "Task").range(from, spaced(task.to)));
            }
            if (checked) mark(task.to + 1, doc.lineAt(task.to).to, "cm-task-done");
          } else if (!ordered) {
            if (touches(node.from, node.to)) mark(node.from, spaced(node.to), "cm-list-marker cm-md-mark");
            else out.push(bullet.range(node.from, spaced(node.to)));
          }
          return;
        }
        case "Blockquote":
          lineClass(node.from, node.to, "cm-quote");
          return;
        case "QuoteMark":
          if (onLine(node.from)) muted(node);
          else hideMark(node);
          return;
        case "FencedCode":
        case "CodeBlock": {
          lineClass(node.from, node.to, "cm-codeblock");
          // The fence keeps its lines, as the block's own margin, and its marks show only with the cursor in the block: nothing moves either way.
          const fence = touches(node.from, node.to) ? "cm-md-mark" : "cm-fence-away";
          for (const child of [...node.getChildren("CodeMark"), ...node.getChildren("CodeInfo")]) mark(child.from, child.to, fence);
          for (let at = doc.lineAt(node.from); at.from <= Math.min(node.to, last.to); at = doc.line(at.number + 1)) {
            coded.add(at.number);
            if (at.number === doc.lines) break;
          }
          return false;
        }
      }
    },
  });

  // A link to another note reads as its words: the note's name, or the words after the bar, and
  // opens that note when pressed. It stays so with the cursor in it. Its brackets, and what the
  // words stand for, show once the writer changes something inside it (`linkBeingTyped`).
  const links = state.field(noteLinks, false) ?? null;
  const typed = state.field(linkBeingTyped, false) ?? null;
  for (let number = first.number; number <= last.number; number++) {
    for (const { from, to, shownFrom, key } of noteLinksOn(state, number)) {
      const note = links?.[key];
      const raw = typed === from && touches(from, to);
      const cls = `cm-wikilink${note === null ? " cm-wikilink-missing" : ""}`;
      const attributes = { "data-wikilink": key, ...(note && !raw ? { "data-note-id": note } : {}) };
      if (to - 2 > shownFrom) out.push(Decoration.mark({ class: cls, attributes }).range(shownFrom, to - 2));
      if (raw) {
        mark(from, shownFrom, "cm-md-mark");
        mark(to - 2, to, "cm-md-mark");
      } else if (to - 2 > shownFrom) {
        hide(from, shownFrom);
        hide(to - 2, to);
      }
    }
  }

  // An empty line between two paragraphs is the space between them, not a line of its own height.
  // The line the cursor has just made, with nothing under it yet, keeps its height until it is left.
  const blank = (number: number) => number >= 1 && number <= doc.lines && doc.line(number).text.trim() === "";
  for (let number = Math.max(2, first.number); number <= last.number; number++) {
    if (!blank(number) || blank(number - 1) || coded.has(number)) continue;
    const at = doc.line(number);
    if (touches(at.from, at.to) && (number === doc.lines || blank(number + 1))) continue;
    out.push(line("cm-gap").range(at.from));
  }

  // A note written on Windows keeps its line endings; their carriage returns are not drawn.
  for (let number = first.number; number <= last.number; number++) {
    const { to, text } = doc.line(number);
    if (text.endsWith("\r")) hide(to - 1, to);
  }
  return Decoration.set(out, true);
}

/** Whether the editor has focus: away from it, every mark is hidden. */
const setFocused = StateEffect.define<boolean>();
export const editorFocused = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setFocused)) value = effect.value;
    return value;
  },
});

const drawn = (view: EditorView) => previewDecorations(view.state, view.state.field(editorFocused), view.viewport);

/** The live preview of the lines on screen, redrawn as the words, the cursor, the focus, the parse or the scroll change. */
const previewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = drawn(view);
    }
    update(update: ViewUpdate) {
      const { state, startState } = update;
      if (
        update.docChanged ||
        update.selectionSet ||
        update.viewportChanged ||
        state.field(editorFocused) !== startState.field(editorFocused) ||
        state.field(noteLinks) !== startState.field(noteLinks) ||
        state.field(linkBeingTyped) !== startState.field(linkBeingTyped) ||
        syntaxTree(state) !== syntaxTree(startState)
      ) {
        this.decorations = drawn(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

export const livePreview: Extension = [
  editorFocused,
  noteLinks,
  linkBeingTyped,
  restOutsideLinks,
  Prec.high(keymap.of(linkEdgeKeys)),
  EditorView.atomicRanges.of(hiddenInLinks),
  previewPlugin,
  EditorView.focusChangeEffect.of((_state, focusing) => setFocused.of(focusing)),
];
