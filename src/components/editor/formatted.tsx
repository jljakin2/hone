import type { SyntaxNode } from "@lezer/common";
import type { ReactNode } from "react";

import { markdownLanguage } from "@/lib/editor/markdown";

// How the live preview draws each part, for words shown outside an editor.
const looks: Record<string, string> = {
  StrongEmphasis: "font-semibold",
  Emphasis: "italic",
  Strikethrough: "line-through",
  InlineCode: "rounded-sm bg-muted px-1 font-mono text-[0.875em]",
  Link: "underline decoration-muted-foreground underline-offset-[0.2em]",
  // As a heading in a paragraph of the essay is drawn: under the point's own.
  ATXHeading: "text-xs font-medium tracking-wide text-muted-foreground",
};

// Marks the preview hides once the cursor is away, and the space after a block's.
const hiddenMarks = new Set(["EmphasisMark", "StrikethroughMark", "LinkMark", "HeaderMark", "QuoteMark"]);

/**
 * Markdown text from `from` to `to` drawn as the live preview draws it away
 * from the cursor: emphasis, code, links and headings, their marks hidden.
 * Only how it looks changes; every other character is shown as typed.
 */
export function Formatted({ text, from = 0, to = text.length }: { text: string; from?: number; to?: number }) {
  const tree = markdownLanguage.parser.parse(text);
  return <>{inside(tree.topNode, text, from, to)}</>;
}

function inside(node: SyntaxNode, text: string, from: number, to: number): ReactNode[] {
  const out: ReactNode[] = [];
  let at = Math.max(node.from, from);
  const end = Math.min(node.to, to);
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.to <= at || child.from >= end) continue;
    if (child.from > at) out.push(text.slice(at, child.from));
    out.push(...part(child, text, Math.max(child.from, from), Math.min(child.to, to)));
    at = Math.min(child.to, end);
    // A heading's or a quote's mark goes with the space after it.
    if ((child.name === "HeaderMark" || child.name === "QuoteMark") && text[at] === " " && at < end) at++;
  }
  if (end > at) out.push(text.slice(at, end));
  return out;
}

function part(node: SyntaxNode, text: string, from: number, to: number): ReactNode[] {
  const name = node.name;
  if (hiddenMarks.has(name)) return [];
  if (name === "CodeMark") return node.parent?.name === "InlineCode" ? [] : [muted(node, text, from, to)];
  if (name === "URL" && node.parent?.name === "Link") return [];
  if (name === "ListMark" && /^[-*+]$/.test(text.slice(node.from, node.to))) {
    return [<span key={node.from} className="text-muted-foreground">•</span>];
  }
  if (name === "ListMark" || name === "CodeInfo") return [muted(node, text, from, to)];
  const look = looks[name] ?? (/^ATXHeading\d$/.test(name) ? looks.ATXHeading : undefined);
  const words = inside(node, text, from, to);
  if (!look) return words;
  return [
    <span key={node.from} className={look}>
      {words}
    </span>,
  ];
}

function muted(node: SyntaxNode, text: string, from: number, to: number) {
  return (
    <span key={node.from} className="text-muted-foreground">
      {text.slice(from, to)}
    </span>
  );
}
