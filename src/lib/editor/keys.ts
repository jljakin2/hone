import type { BlockKind } from "./format";

/**
 * A key as CodeMirror writes it (`Mod-Shift-s`), what it does in plain words,
 * and, where a Mac differs, its key there. The editor binds these and the
 * keys panel lists them, so the two cannot drift apart.
 */
export type NoteKey = { label: string; keys: string; mac?: string };

/** The note's keys that are not a line kind. */
export const noteKeys = {
  bold: { label: "Bold", keys: "Mod-b" },
  italic: { label: "Italic", keys: "Mod-i" },
  link: { label: "Add a link", keys: "Mod-k" },
  strike: { label: "Strikethrough", keys: "Mod-Shift-s" },
  code: { label: "Inline code", keys: "Mod-e" },
  list: { label: "Bullet", keys: "Mod-Shift-8" },
  quote: { label: "Quote", keys: "Mod-Shift-9" },
  indent: { label: "Indent a list line", keys: "Tab" },
  outdent: { label: "Outdent a list line", keys: "Shift-Tab" },
  slash: { label: "Choose a block", keys: "/" },
  openLink: { label: "Open the note a [[link]] names, with the cursor in it", keys: "Mod-Enter" },
  // CodeMirror's own history keys, which the editor takes as they come.
  undo: { label: "Undo", keys: "Mod-z" },
  redo: { label: "Redo", keys: "Mod-y", mac: "Mod-Shift-z" },
} satisfies Record<string, NoteKey>;

/** Notion's Cmd or Ctrl+Alt and a number, which turns the line into a kind of block (decision 0031). */
export type LineKey = NoteKey & { digit: number; kind: BlockKind | "numbered" | "text"; level?: 1 | 2 | 3 };

export const lineKeys: readonly LineKey[] = (
  [
    { digit: 0, label: "Plain text", kind: "text" },
    { digit: 1, label: "Heading 1", kind: "heading", level: 1 },
    { digit: 2, label: "Heading 2", kind: "heading", level: 2 },
    { digit: 3, label: "Heading 3", kind: "heading", level: 3 },
    { digit: 4, label: "To-do", kind: "checklist" },
    { digit: 5, label: "Bullet", kind: "list" },
    { digit: 6, label: "Numbered list", kind: "numbered" },
    { digit: 8, label: "Code block", kind: "code" },
  ] as const
).map((line) => ({ ...line, keys: `Mod-Alt-${line.digit}` }));

/** The key that turns the line into this kind, as the slash list and the toolbar show it. */
export function lineKey(kind: LineKey["kind"], level?: 1 | 2 | 3): string {
  return lineKeys.find((line) => line.kind === kind && line.level === level)!.keys;
}

/** Markdown the live preview draws as it is typed at the start of a line. */
export const markdownMarks: readonly { label: string; marks: readonly string[] }[] = [
  { label: "Heading", marks: ["#", "##", "###"] },
  { label: "Bullet", marks: ["-"] },
  { label: "Numbered list", marks: ["1."] },
  { label: "To-do", marks: ["- [ ]"] },
  { label: "Quote", marks: [">"] },
  { label: "Code block", marks: ["```"] },
];
