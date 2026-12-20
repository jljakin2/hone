import { describe, expect, it } from "vitest";

import { embeddedImages, foundEffect } from "./embeds";
import { editorState } from "./setup";

/**
 * Every shape of note Hone holds, as stored. The editor must give each back
 * byte for byte: when it is opened, and when something elsewhere in it is
 * changed and changed back. This covers the editor alone, not the save after
 * it: the save turns Windows line endings into "\n" (src/lib/notes/note-save.ts).
 */
const notes: [string, string][] = [
  ["empty", ""],
  ["one line", "A note."],
  ["vault frontmatter", "---\ntitle: Small habits\ntags: [habits, Writing]\nkind: quote\naliases:\n  - Tiny habits\n---\nHabits compound, like [[ideas/Compounding|compounding]] interest.\n"],
  ["tags and wikilinks", "A vault for testing the import. #start\n\nThis note has no frontmatter. It leads to [[Habits]] and to [[Missing note]].\n"],
  ["fenced code holding a tag", "---\ntags: \"growth, Habits\"\n---\nSmall gains add up. See [[Habits#Why it works]]. #area/money\n\n```\n#not-a-tag and [[Not a link]]\n```\n"],
  ["markdown link and embed", "Focus is built like [a habit](../Habits.md). Back to [[Welcome]].\n\n![[diagram.png]]\n\nThis one points at [[Gone]].\n"],
  ["CRLF", "First line\r\nSecond line\r\n\r\n- a\r\n- b\r\n"],
  ["mixed line endings", "unix\nwindows\r\nold mac\rend"],
  ["trailing spaces as a hard break", "Two spaces at the end  \nthen this.   \n"],
  ["tabs", "\tindented with a tab\n- item\n\t- nested with a tab\n"],
  ["nested lists", "- one\n  - one a\n    - one a i\n- two\n1. first\n   1. first a\n2. second\n"],
  ["tasks", "- [ ] open\n- [x] done\n- [X] done in capitals\n  - [ ] nested\n"],
  ["headings of every level", "# One\n## Two\n### Three\n#### Four\n##### Five\n###### Six\n####### not a heading\n#no space\n"],
  ["setext headings", "Title\n=====\n\nSub\n---\n"],
  ["emphasis of every kind", "*a* _b_ **c** __d__ ***e*** ~~f~~ `g` ``h ` i``\n"],
  ["quotes", "> quoted\n> > nested\n>no space\n"],
  ["raw HTML", "<details>\n<summary>More</summary>\n\n<b>bold</b> &amp; <br/>\n</details>\n<!-- a comment -->\n"],
  ["long unbroken string", `https://example.com/${"averylongunbrokenpathsegment".repeat(40)}`],
  ["emoji", "Joy 😀👍🏽 and a family 👨‍👩‍👧‍👦, flags 🇳🇿\n"],
  ["CJK", "日本語の文章。中文段落。한국어 문장.\n"],
  ["right to left", "שלום עולם and مرحبا\n"],
  ["unusual whitespace", "non\u00a0breaking, zero\u200bwidth, form\ffeed, vertical\vtab\n"],
  ["no trailing newline after a list", "- last"],
  ["only newlines", "\n\n\n"],
  ["a table", "| a | b |\n|---|---|\n| 1 | 2 |\n"],
  ["escapes and entities", "\\*not em\\* &copy; &#169; \\# not a heading\n"],
  ["a slash at the start of a line", "/ not a command\n/usr/bin\n"],
  ["image embeds of every shape", "![[a.png]]\n![[img/b.png|300]]\n![[c.jpg|300x200]] beside words\n![A chart](<d e.png>)\n![](f%20g.webp)\n![](https://example.com/h.png)\n![[gone.png]]\r\n"],
];

describe("the editor, not the save, keeps every note byte for byte", () => {
  it.each(notes)("%s: opened", (_, note) => {
    expect(editorState({ doc: note }).doc.toString()).toBe(note);
  });

  it.each(notes)("%s: edited elsewhere and back", (_, note) => {
    const state = editorState({ doc: note });
    const added = state.update({ changes: { from: 0, insert: "Hello " } }).state;
    expect(added.doc.toString()).toBe(`Hello ${note}`);
    const back = added.update({ changes: { from: 0, to: 6 } }).state;
    expect(back.doc.toString()).toBe(note);
    const end = state.update({ changes: { from: note.length, insert: "!" } }).state;
    expect(end.doc.toString()).toBe(`${note}!`);
  });
});

describe("with images shown in place, the editor still keeps every note byte for byte", () => {
  const files = new Map(
    ["a.png", "img/b.png", "c.jpg", "d e.png", "f g.webp"].map((target) => [
      target,
      { target, id: target, url: `https://signed/${target}`, kind: "image" as const, width: 10, height: 10, bytes: 1 },
    ]),
  );
  const shown = (doc: string) =>
    editorState({ doc, extensions: embeddedImages({ scope: "round-trip", resolve: () => new Promise(() => {}) }) }).update({
      effects: foundEffect.of(new Map([...files, ["gone.png", null]])),
    }).state;

  it.each(notes)("%s: opened, edited elsewhere and back", (_, note) => {
    const state = shown(note);
    expect(state.doc.toString()).toBe(note);
    const added = state.update({ changes: { from: 0, insert: "Hello " } }).state;
    expect(added.update({ changes: { from: 0, to: 6 } }).state.doc.toString()).toBe(note);
  });
});
