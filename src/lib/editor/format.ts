import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { SyntaxNode } from "@lezer/common";
import {
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type SelectionRange,
  type StateCommand,
  type TransactionSpec,
} from "@codemirror/state";

export type { StateCommand };

/** The marks the writer can put round a span: bold, italic, strikethrough and code. */
export type InlineMark = "**" | "*" | "~~" | "`";

/** How many of `char` run from `pos` backwards (`step` -1) or forwards (1). */
function runOf(state: EditorState, pos: number, char: string, step: -1 | 1): number {
  let count = 0;
  while (state.doc.sliceString(step < 0 ? pos - count - 1 : pos + count, step < 0 ? pos - count : pos + count + 1) === char) {
    count++;
    if (count > 3) break;
  }
  return count;
}

/** Whether a run of `count` marks holds `mark`: `***` holds both `*` and `**`. */
function holds(mark: InlineMark, count: number): boolean {
  if (mark === "**") return count === 2 || count === 3;
  if (mark === "~~") return count === 2;
  if (mark === "*") return count === 1 || count === 3;
  return count === 1;
}

/**
 * Puts a mark round each selection, or takes it off if it is already there,
 * just outside the selection or at its edges. An empty selection gets an empty
 * pair with the cursor between. Spaces at a selection's edges stay outside the
 * marks, where Markdown needs them.
 */
export function toggleInline(mark: InlineMark): StateCommand {
  const size = mark.length;
  const char = mark[0];
  return ({ state, dispatch }) => {
    const tr = state.changeByRange((range) => {
      if (range.empty) {
        return { changes: { from: range.from, insert: mark + mark }, range: EditorSelection.cursor(range.from + size) };
      }
      let { from, to } = snapped(state, range.from, range.to);
      const text = state.doc.sliceString(from, to);
      if (text.trim()) {
        from += text.length - text.trimStart().length;
        to -= text.length - text.trimEnd().length;
      }
      if (holds(mark, runOf(state, from, char, -1)) && holds(mark, runOf(state, to, char, 1))) {
        return {
          changes: [
            { from: from - size, to: from },
            { from: to, to: to + size },
          ],
          range: EditorSelection.range(from - size, to - size),
        };
      }
      if (to - from > size * 2 && holds(mark, runOf(state, from, char, 1)) && holds(mark, runOf(state, to, char, -1))) {
        return {
          changes: [
            { from, to: from + size },
            { from: to - size, to },
          ],
          range: EditorSelection.range(from, to - size * 2),
        };
      }
      return {
        changes: [
          { from, insert: mark },
          { from: to, insert: mark },
        ],
        range: EditorSelection.range(from + size, to + size),
      };
    });
    dispatch(state.update(tr, { scrollIntoView: true, userEvent: "input.format" }));
    return true;
  };
}

type InlineLink = { from: number; to: number; words: [number, number] };

function treeOf(state: EditorState) {
  return ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state);
}

/** Every inline link, `[words](address)`, that `from` to `to` reaches into; a cursor must be inside one. */
function linksTouching(state: EditorState, from: number, to: number): InlineLink[] {
  const links: InlineLink[] = [];
  treeOf(state).iterate({
    from: Math.max(0, from - 1),
    to: Math.min(state.doc.length, to + 1),
    enter(node) {
      if (node.name !== "Link") return;
      const marks = node.node.getChildren("LinkMark");
      const reaches = from === to ? node.from < from && from < node.to : from < node.to && to > node.from;
      if (marks.length >= 3 && reaches) links.push({ from: node.from, to: node.to, words: [marks[0].to, marks[1].from] });
      return false;
    },
  });
  return links;
}

/**
 * A selection as far as formatting can take it without splitting Markdown's
 * syntax: an end inside a link's brackets or address, or a selection reaching
 * part way into a link, covers the whole link; an end inside a run of
 * emphasis or strikethrough marks moves out of the run, away from the words
 * it marks.
 */
function snapped(state: EditorState, from: number, to: number): { from: number; to: number } {
  const [startLink] = linksTouching(state, from, from);
  if (startLink && !(from >= startLink.words[0] && to <= startLink.words[1])) from = startLink.from;
  const [endLink] = linksTouching(state, to, to);
  if (endLink && !(from >= endLink.words[0] && to <= endLink.words[1])) to = endLink.to;
  const outOfMarks = (pos: number) => {
    const node = treeOf(state).resolveInner(pos, 1);
    if ((node.name !== "EmphasisMark" && node.name !== "StrikethroughMark") || node.from >= pos || node.to <= pos) return pos;
    return node.parent && node.from === node.parent.from ? node.from : node.to;
  };
  return { from: outOfMarks(from), to: outOfMarks(to) };
}

/**
 * Makes a link of each selection, with the cursor where the address goes. A
 * selected address becomes the link's address, with the cursor on its words.
 * A selection that touches links, or a cursor in one, takes every one of them
 * off instead, leaving their words selected: a link never goes inside a link,
 * and its syntax is never split.
 */
export const insertLink: StateCommand = ({ state, dispatch }) => {
  const tr = state.changeByRange((range) => {
    const links = linksTouching(state, range.from, range.to);
    if (links.length) {
      const changes = state.changes(
        links.map((link) => ({ from: link.from, to: link.to, insert: state.doc.sliceString(link.words[0], link.words[1]) })),
      );
      const from = changes.mapPos(Math.min(range.from, links[0].from), -1);
      const to = changes.mapPos(Math.max(range.to, links[links.length - 1].to), 1);
      return { changes, range: EditorSelection.range(from, to) };
    }
    const text = state.doc.sliceString(range.from, range.to);
    const insert = /^https?:\/\/\S+$/.test(text) ? `[](${text})` : `[${text}]()`;
    const cursor = insert.startsWith("[]") ? range.from + 1 : range.from + text.length + 3;
    return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(cursor) };
  });
  dispatch(state.update(tr, { scrollIntoView: true, userEvent: "input.format" }));
  return true;
};

/**
 * Cmd or Ctrl+K: a link when there are words to link or a link to take off,
 * as in Notion. With only a cursor outside a link, the key is left for the
 * app, which opens its command menu.
 */
export const linkKey: StateCommand = (target) => {
  const { state } = target;
  if (state.selection.ranges.every((range) => range.empty && !linksTouching(state, range.from, range.to).length)) return false;
  return insertLink(target);
};

/** The kinds of line the writer can turn a line into. */
export type BlockKind = "heading" | "list" | "checklist" | "quote" | "code";

const blockPrefixes = { heading: "## ", list: "- ", checklist: "- [ ] ", quote: "> " } as const;

/** A line's indentation, then the Markdown that makes it a heading, a list item, a task or a quote. */
const linePrefix = /^(\s*)(#{1,6}[ \t]+|[-*+][ \t]+\[[ xX]\][ \t]+|[-*+][ \t]+|\d+[.)][ \t]+|>[ \t]?)?/;

function kindOfPrefix(prefix: string | undefined): BlockKind | "numbered" | null {
  if (!prefix) return null;
  if (prefix.startsWith("#")) return "heading";
  if (prefix.startsWith(">")) return "quote";
  if (/^\d/.test(prefix)) return "numbered";
  return prefix.includes("[") ? "checklist" : "list";
}

/** Every line a selection touches, once each, skipping blank ones in a selection of several. */
function linesOf(state: EditorState) {
  const seen = new Map<number, ReturnType<EditorState["doc"]["lineAt"]>>();
  for (const range of state.selection.ranges) {
    for (let pos = range.from; pos <= range.to; ) {
      const line = state.doc.lineAt(pos);
      seen.set(line.number, line);
      pos = line.to + 1;
    }
  }
  const lines = [...seen.values()];
  return lines.length > 1 ? lines.filter((line) => line.text.trim()) : lines;
}

/** Cursors move past what is put in front of them; selections grow to hold it. */
function mapSelection(state: EditorState, changes: ReturnType<EditorState["changes"]>) {
  return EditorSelection.create(
    state.selection.ranges.map((range: SelectionRange) =>
      range.empty ? EditorSelection.cursor(changes.mapPos(range.head, 1)) : range.map(changes),
    ),
    state.selection.mainIndex,
  );
}

/** The fenced code block the cursor is in, as the lines of its fences, or null. */
function fenceAt(state: EditorState): { open: number; close: number | null } | null {
  const { head } = state.selection.main;
  const inFence = (side: -1 | 1) => {
    for (let node: SyntaxNode | null = treeOf(state).resolveInner(head, side); node; node = node.parent) {
      if (node.name === "FencedCode") return node;
    }
    return null;
  };
  // At the start of the opening fence, the node before the cursor is the line above.
  const node = inFence(-1) ?? inFence(1);
  if (node) {
    const marks = node.getChildren("CodeMark");
    const open = state.doc.lineAt(node.from).number;
    const close = marks.length > 1 ? state.doc.lineAt(marks[marks.length - 1].from).number : null;
    return { open, close: close === open ? null : close };
  }
  return null;
}

/** Takes away the fences round a code block, leaving its lines as they are. */
function unfence(state: EditorState, fence: { open: number; close: number | null }): ChangeSpec[] {
  const { doc } = state;
  const lineGone = (number: number) => {
    const line = doc.line(number);
    return number < doc.lines ? { from: line.from, to: line.to + 1 } : { from: Math.max(0, line.from - 1), to: line.to };
  };
  return fence.close === null ? [lineGone(fence.open)] : [lineGone(fence.open), lineGone(fence.close)];
}

/**
 * Turns the lines under the selection into a kind of block, swapping any other
 * kind they were, or back into plain lines if they all are that kind already.
 * A heading of a given `level` swaps a heading of another level; with none,
 * any heading counts and a new one is `##`. Numbered lines count up from 1.
 * Code is fenced round the lines, and the fences come off a code block the
 * cursor is in; plain text takes off whatever the lines were.
 */
export function toggleBlock(kind: BlockKind | "numbered" | "text", level?: 1 | 2 | 3): StateCommand {
  return ({ state, dispatch }) => {
    const lines = linesOf(state);
    let specs: ChangeSpec[];
    const fence = kind === "code" || kind === "text" ? fenceAt(state) : null;
    if (fence) {
      specs = unfence(state, fence);
    } else if (kind === "code") {
      const first = lines[0];
      const last = lines[lines.length - 1];
      if (!first.text && lines.length === 1) {
        const changes = state.changes({ from: first.from, insert: "```\n\n```" });
        dispatch(state.update({ changes, selection: EditorSelection.cursor(first.from + 4), userEvent: "input.format" }));
        return true;
      }
      // The cursor stays inside the fences, at the end of the words when it was there.
      const changes = state.changes([
        { from: first.from, insert: "```\n" },
        { from: last.to, insert: "\n```" },
      ]);
      const selection = EditorSelection.create(
        state.selection.ranges.map((range) =>
          EditorSelection.range(
            changes.mapPos(range.anchor, range.anchor >= last.to ? -1 : 1),
            changes.mapPos(range.head, range.head >= last.to ? -1 : 1),
          ),
        ),
        state.selection.mainIndex,
      );
      dispatch(state.update({ changes, selection, userEvent: "input.format" }));
      return true;
    } else {
      const parsed = lines.map((line) => ({ line, match: linePrefix.exec(line.text)! }));
      const isKind = (prefix: string | undefined) =>
        kindOfPrefix(prefix) === kind && (kind !== "heading" || !level || /^#+/.exec(prefix!)![0].length === level);
      const all = kind === "text" || parsed.every(({ match }) => isKind(match[2]));
      const prefix = (index: number) =>
        kind === "text" ? "" : kind === "numbered" ? `${index + 1}. ` : kind === "heading" && level ? `${"#".repeat(level)} ` : blockPrefixes[kind];
      specs = parsed.map(({ line, match }, index) => {
        const from = line.from + match[1].length;
        return { from, to: from + (match[2]?.length ?? 0), insert: all ? "" : prefix(index) };
      });
    }
    const changes = state.changes(specs);
    dispatch(state.update({ changes, selection: mapSelection(state, changes), userEvent: "input.format" }));
    return true;
  };
}

/** A list item, a task, a numbered item or a quote, as far as its text begins. */
const continued = /^(\s*)(?:([-*+])( \[[ xX]\])?|(\d+)([.)])|(>))( |$)/;

/**
 * Enter. On a list item, a task, a numbered item or a quote, the next line
 * starts the same way, as in Obsidian; on one left empty, the mark goes and
 * the list ends. Elsewhere it is a plain new line, as a textarea gives.
 */
export const continueMarkup: StateCommand = ({ state, dispatch }) => {
  const tr = state.changeByRange((range) => {
    const line = state.doc.lineAt(range.from);
    const match = continued.exec(line.text);
    const prefixEnd = match ? line.from + match[0].length : 0;
    if (!match || range.from < prefixEnd) {
      return { changes: { from: range.from, to: range.to, insert: "\n" }, range: EditorSelection.cursor(range.from + 1) };
    }
    if (!line.text.slice(match[0].length).trim() && range.to >= line.to) {
      return { changes: { from: line.from, to: line.to }, range: EditorSelection.cursor(line.from) };
    }
    const [, indent, bullet, task, number, delimiter] = match;
    const next = bullet ? `${bullet} ${task ? "[ ] " : ""}` : number ? `${Number(number) + 1}${delimiter} ` : "> ";
    const insert = `\n${indent}${next}`;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(range.from + insert.length),
    };
  });
  dispatch(state.update(tr, { scrollIntoView: true, userEvent: "input" }));
  return true;
};

/** Ticks or unticks the task on the line at `pos`, or null if it holds none. */
export function toggleTaskAt(state: EditorState, pos: number): TransactionSpec | null {
  const line = state.doc.lineAt(pos);
  const match = /^(\s*(?:[-*+]|\d+[.)])[ \t]+\[)([ xX])\]/.exec(line.text);
  if (!match) return null;
  const at = line.from + match[1].length;
  return { changes: { from: at, to: at + 1, insert: match[2] === " " ? "x" : " " }, userEvent: "input.format" };
}

/** A format the toolbar can show as on. */
export type Format = "bold" | "italic" | "link" | "heading" | "list" | "quote";

/** The formats the cursor, or the head of the selection, is in. */
export function activeFormats(state: EditorState): Set<Format> {
  const tree = treeOf(state);
  const formats = new Set<Format>();
  for (let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(state.selection.main.head, -1); node; node = node.parent) {
    if (node.name === "StrongEmphasis") formats.add("bold");
    else if (node.name === "Emphasis") formats.add("italic");
    else if (node.name === "Link") formats.add("link");
    else if (/Heading\d$/.test(node.name)) formats.add("heading");
    else if (node.name === "BulletList") formats.add("list");
    else if (node.name === "Blockquote") formats.add("quote");
  }
  return formats;
}

/** A bullet, a task or a numbered item, as far as its marker. */
const listLine = /^\s*(?:[-*+]|\d+[.)])[ \t]/;

/**
 * Tab and Shift+Tab: list lines go in or out a level, as in Notion; out only
 * while one is in. Anywhere else the key is left to the page, where it moves
 * between fields.
 */
export function onListLines(command: StateCommand, { outdent = false } = {}): StateCommand {
  return (target) => {
    const lines = linesOf(target.state);
    const take = lines.every((line) => listLine.test(line.text)) && (!outdent || lines.some((line) => /^\s/.test(line.text)));
    return take && command(target);
  };
}
