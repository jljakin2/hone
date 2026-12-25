import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { StateEffect, StateField, type EditorState, type Extension, type Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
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
        case "CodeBlock":
          lineClass(node.from, node.to, "cm-codeblock");
          for (const child of [...node.getChildren("CodeMark"), ...node.getChildren("CodeInfo")]) muted(child);
          return false;
      }
    },
  });

  // A link to another note reads as its words: the note's name, or the words after the bar. Its
  // brackets, and the name before a bar, show while the cursor is in it. Only then is it not a
  // link to press, so it can be put right.
  const links = state.field(noteLinks, false) ?? null;
  for (let number = first.number; number <= last.number; number++) {
    const at = doc.line(number);
    if (!at.text.includes("[[")) continue;
    for (const found of at.text.matchAll(wikilink)) {
      const from = at.from + found.index;
      const to = from + found[0].length;
      let code = false;
      for (let node: SyntaxNode | null = tree.resolveInner(from + 1, 1); node && !code; node = node.parent) code = inCode.has(node.name);
      if (code) continue;
      const [, target, alias] = found;
      const shownFrom = alias ? from + 2 + target.length + 1 : from + 2;
      const key = linkKey(target);
      const note = links?.[key];
      const active = touches(from, to);
      const cls = `cm-wikilink${note === null ? " cm-wikilink-missing" : ""}`;
      const attributes = { "data-wikilink": key, ...(note && !active ? { "data-note-id": note } : {}) };
      if (to - 2 > shownFrom) out.push(Decoration.mark({ class: cls, attributes }).range(shownFrom, to - 2));
      if (active) {
        mark(from, shownFrom, "cm-md-mark");
        mark(to - 2, to, "cm-md-mark");
      } else {
        hide(from, shownFrom);
        hide(to - 2, to);
      }
    }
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
  previewPlugin,
  EditorView.focusChangeEffect.of((_state, focusing) => setFocused.of(focusing)),
];
