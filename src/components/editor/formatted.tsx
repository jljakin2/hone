import type { SyntaxNode } from "@lezer/common";
import type { ReactNode } from "react";

import { markdownLanguage } from "@/lib/editor/markdown";
import { linkKey, wikilink } from "@/lib/notes/wikilinks";
import { cn } from "@/lib/utils";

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

const headings = [
  "text-[1.15em] leading-[1.35] font-[650] tracking-[-0.01em]",
  "text-[1em] leading-normal font-[650]",
  "text-[0.875em] leading-[1.6] font-semibold text-muted-foreground",
];

/**
 * A note's words as its editor draws them away from the cursor, line for
 * line, for the moment before the editor has loaded: headings at their size,
 * bullets, links to other notes as their words, and no mark in sight. It is
 * not for reading by a screen reader or for typing in; the field's own
 * textarea is under it for both.
 */
export function ReadView({ text, links: known, className }: { text: string; links?: Readonly<Record<string, string | null>>; className?: string }) {
  const tree = markdownLanguage.parser.parse(text);
  const lines = text.split("\n");
  // Where each line starts in the text.
  const starts = lineStarts(lines);
  const links = [...text.matchAll(wikilink)]
    .map((found) => ({
      from: found.index,
      to: found.index + found[0].length,
      // The words after the bar, or the note's name without the folders before it.
      shown: found[2] || found[1].slice(found[1].lastIndexOf("/") + 1),
      missing: known?.[linkKey(found[1])] === null,
    }))
    .filter((link) => !inCode(tree.resolveInner(link.from, 1)));
  return (
    <div className={cn("wrap-anywhere whitespace-pre-wrap", className)}>
      {lines.map((line, index) => {
        const from = starts[index];
        let level = 0;
        let depth = -1;
        let bulleted = false;
        let coded = false;
        for (let node: SyntaxNode | null = tree.resolveInner(from + line.length - line.trimStart().length, 1); node; node = node.parent) {
          const heading = /^ATXHeading(\d)$/.exec(node.name);
          if (heading && node.from === from) level = Number(heading[1]);
          if (node.name === "ListMark") bulleted = true;
          if (node.name === "BulletList" || node.name === "OrderedList") depth++;
          if (node.name === "FencedCode" || node.name === "CodeBlock") coded = true;
        }
        // An empty line under words is the space between two paragraphs, as the editor draws it; any other is a line.
        if (!line.trim() && !coded) return <div key={from} className={index > 0 && lines[index - 1].trim() ? "h-[0.9em]" : "min-h-[1lh]"} />;
        const spaced = level > 0 && index > 0 && lines[index - 1].trim() !== "";
        return (
          <div
            key={from}
            className={cn(
              level > 0 && headings[Math.min(level, 3) - 1],
              level > 0 && "pb-[0.35em]",
              spaced && "pt-[1.4em]",
              // As the editor sets a list item: in by a step a level, its marker in the margin, wrapped lines under its words.
              bulleted && "-indent-[1.5em]",
              coded && "min-h-[1lh] bg-muted px-[0.75em] font-mono text-[0.875em]",
            )}
            style={bulleted ? { paddingInlineStart: `${(Math.max(0, depth) + 1) * 1.5}em` } : undefined}
          >
            {inside(tree.topNode, text, from, from + line.length, links)}
          </div>
        );
      })}
    </div>
  );
}

type Shown = { from: number; to: number; shown: string; missing: boolean };

function inCode(node: SyntaxNode | null): boolean {
  for (let at = node; at; at = at.parent) if (/Code/.test(at.name)) return true;
  return false;
}

function lineStarts(lines: string[]): number[] {
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  return starts;
}

const linkLook = "underline decoration-muted-foreground/55 decoration-from-font underline-offset-[0.2em]";

/**
 * The text from `from` to `to`, drawn part by part. `links`, on a note's page,
 * are its links to other notes: each is shown as the words it reads as,
 * whatever the parser made of its brackets.
 */
function inside(node: SyntaxNode, text: string, from: number, to: number, links?: Shown[]): ReactNode[] {
  const out: ReactNode[] = [];
  let at = Math.max(node.from, from);
  const end = Math.min(node.to, to);
  const plain = (stop: number) => {
    if (stop > at) out.push(text.slice(at, stop));
    at = Math.max(at, stop);
  };
  /** A link to another note that starts before `stop`, if the words have reached one. */
  const link = (stop: number) => links?.find((one) => one.to > at && one.from < stop && one.from < end);
  const upTo = (stop: number) => {
    for (let found = link(stop); found; found = link(stop)) {
      plain(found.from);
      if (found.from >= at) {
        out.push(
          <span key={`w${found.from}`} className={cn(linkLook, found.missing && "text-muted-foreground decoration-dashed")}>
            {found.shown}
          </span>,
        );
      }
      at = Math.min(Math.max(at, found.to), end);
    }
    plain(stop);
  };
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.to <= at || child.from >= end) continue;
    upTo(child.from);
    // A link to another note has been drawn whole; the parser's pieces of it are passed over.
    if (child.to <= at) continue;
    if (Math.max(child.from, from) < at) {
      upTo(Math.min(child.to, end));
      continue;
    }
    out.push(...part(child, text, Math.max(child.from, from), Math.min(child.to, to), links));
    at = Math.min(child.to, end);
    // A heading's or a quote's mark goes with the space after it.
    if ((child.name === "HeaderMark" || child.name === "QuoteMark" || (links && child.name === "ListMark")) && text[at] === " " && at < end) at++;
  }
  upTo(end);
  return out;
}

function part(node: SyntaxNode, text: string, from: number, to: number, links?: Shown[]): ReactNode[] {
  const name = node.name;
  // Square brackets round words that link nowhere are only brackets.
  const bare = (link: SyntaxNode | null) => !!links && link?.name === "Link" && !link.getChild("URL");
  if (hiddenMarks.has(name)) return bare(node.parent) ? [text.slice(from, to)] : [];
  if (name === "CodeMark") return node.parent?.name === "InlineCode" ? [] : [links ? unseen(node, text, from, to) : muted(node, text, from, to)];
  if (name === "CodeInfo" && links) return [unseen(node, text, from, to)];
  if (name === "URL" && node.parent?.name === "Link") return [];
  if (name === "ListMark" && /^[-*+]$/.test(text.slice(node.from, node.to))) {
    return [
      <span key={node.from} className={cn("text-muted-foreground", links && "inline-block min-w-[1.5em] pe-[0.5em] text-end indent-0")}>
        •
      </span>,
    ];
  }
  if (name === "ListMark" || name === "CodeInfo") return [muted(node, text, from, to)];
  // On a note's page a heading's size is its line's.
  const heading = /^ATXHeading\d$/.test(name);
  const look = (links && heading) || bare(node) ? undefined : (looks[name] ?? (heading ? looks.ATXHeading : undefined));
  const shown = inside(node, text, from, to, links);
  if (!look) return shown;
  return [
    <span key={node.from} className={look}>
      {shown}
    </span>,
  ];
}

/** A fence's marks on a note's page: in their place, and not seen. */
function unseen(node: SyntaxNode, text: string, from: number, to: number) {
  return (
    <span key={node.from} className="invisible">
      {text.slice(from, to)}
    </span>
  );
}

function muted(node: SyntaxNode, text: string, from: number, to: number) {
  return (
    <span key={node.from} className="text-muted-foreground">
      {text.slice(from, to)}
    </span>
  );
}
