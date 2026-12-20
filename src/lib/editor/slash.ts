import { EditorSelection, StateEffect, StateField, type EditorState, type TransactionSpec } from "@codemirror/state";

import type { BlockKind } from "./format";
import { lineKey, noteKeys } from "./keys";

/** A block the slash menu offers, with the Markdown it writes and the key that makes it, which the menu shows beside it. */
export type Block = { kind: BlockKind; label: string; mark: string; keys: string; insert: string; words: readonly string[] };

export const blocks: readonly Block[] = [
  { kind: "heading", label: "Heading", mark: "##", keys: lineKey("heading", 2), insert: "## ", words: ["heading", "title", "h2"] },
  { kind: "list", label: "List", mark: "-", keys: lineKey("list"), insert: "- ", words: ["list", "bullet", "bulleted"] },
  { kind: "checklist", label: "Checklist", mark: "- [ ]", keys: lineKey("checklist"), insert: "- [ ] ", words: ["checklist", "todo", "to-do", "task", "checkbox"] },
  { kind: "quote", label: "Quote", mark: ">", keys: noteKeys.quote.keys, insert: "> ", words: ["quote", "blockquote"] },
  { kind: "code", label: "Code", mark: "```", keys: lineKey("code"), insert: "```", words: ["code", "fence"] },
];

/** The blocks whose name, or another word for them, starts with what was typed after the slash. */
export function matchingBlocks(query: string): Block[] {
  const typed = query.toLowerCase();
  return blocks.filter((block) => block.words.some((word) => word.startsWith(typed)));
}

type Slash = { from: number; query: string; selected: number };

/** Closes the menu and leaves the slash as typed. */
export const closeSlash = StateEffect.define<null>();
/** Moves the choice by this many rows, round the ends. */
export const moveSlash = StateEffect.define<number>();

/**
 * The slash menu: open from a slash typed at the start of a line, as in
 * Notion, until a space, a typed word that names no block, Escape, a pick or
 * the cursor leaving it. What is typed after the slash narrows the blocks.
 */
export const slashField = StateField.define<Slash | null>({
  create: () => null,
  update(value, tr) {
    if (tr.effects.some((effect) => effect.is(closeSlash))) return null;
    let from = value ? tr.changes.mapPos(value.from, 1) : -1;
    if (!value && tr.docChanged && tr.isUserEvent("input.type")) {
      tr.changes.iterChanges((_fromA, _toA, fromB, _toB, inserted) => {
        if (inserted.toString() !== "/") return;
        const line = tr.state.doc.lineAt(fromB);
        if (!line.text.slice(0, fromB - line.from).trim()) from = fromB;
      });
    }
    if (from < 0) return null;
    const { doc, selection } = tr.state;
    const head = selection.main;
    if (doc.sliceString(from, from + 1) !== "/" || !head.empty || head.head <= from || head.head > doc.lineAt(from).to) return null;
    const query = doc.sliceString(from + 1, head.head);
    const count = matchingBlocks(query).length;
    if (/\s/.test(query) || !count) return null;
    let selected = value && value.query === query ? value.selected : 0;
    for (const effect of tr.effects) if (effect.is(moveSlash)) selected = (((selected + effect.value) % count) + count) % count;
    return { from, query, selected };
  },
});

/** The ids the slash menu's list and rows go by, so the field can point at the chosen one. */
export const slashIds = (uid: string) => ({
  list: `${uid}-blocks`,
  option: (kind: string) => `${uid}-block-${kind}`,
});

/** The open menu: where its slash is, what follows it and which row is chosen; or null. */
export function slashOf(state: EditorState): Slash | null {
  return state.field(slashField, false) ?? null;
}

/** Puts a block's Markdown where the slash and what followed it were typed. */
export function pickBlock(state: EditorState, kind: BlockKind): TransactionSpec {
  const slash = slashOf(state);
  const block = blocks.find((item) => item.kind === kind)!;
  const from = slash?.from ?? state.selection.main.from;
  const to = slash ? state.selection.main.head : from;
  if (kind === "code") {
    const end = state.doc.lineAt(from).to;
    const insert = `\`\`\`\n${state.doc.sliceString(to, end)}\n\`\`\``;
    return {
      changes: { from, to: end, insert },
      selection: EditorSelection.cursor(from + 4),
      effects: closeSlash.of(null),
      userEvent: "input.format",
      scrollIntoView: true,
    };
  }
  return {
    changes: { from, to, insert: block.insert },
    selection: EditorSelection.cursor(from + block.insert.length),
    effects: closeSlash.of(null),
    userEvent: "input.format",
    scrollIntoView: true,
  };
}
