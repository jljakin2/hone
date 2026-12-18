import { EditorSelection, type EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { activeFormats, continueMarkup, insertLink, toggleBlock, toggleInline, toggleTaskAt, type StateCommand } from "./format";
import { editorState } from "./setup";

/** `|` marks the cursor; `[` and `]` a selection. */
function at(text: string): EditorState {
  const cursor = text.indexOf("|");
  if (cursor >= 0) return editorState({ doc: text.replace("|", ""), selection: EditorSelection.cursor(cursor) });
  const from = text.indexOf("[");
  const to = text.indexOf("]") - 1;
  return editorState({ doc: text.replace("[", "").replace("]", ""), selection: EditorSelection.range(from, to) });
}

/** The text after a command, with the cursor or selection marked the same way. */
function after(command: StateCommand, text: string): string {
  let state = at(text);
  const ran = command({ state, dispatch: (tr) => (state = tr.state) });
  expect(ran).toBe(true);
  const { from, to } = state.selection.main;
  const doc = state.doc.toString();
  return from === to ? `${doc.slice(0, from)}|${doc.slice(from)}` : `${doc.slice(0, from)}[${doc.slice(from, to)}]${doc.slice(to)}`;
}

/** `«` and `»` mark a selection, where a link's own brackets would make `[` and `]` ambiguous. */
function across(command: StateCommand, text: string): string {
  const from = text.indexOf("«");
  const to = text.indexOf("»") - 1;
  let state = editorState({ doc: text.replace("«", "").replace("»", ""), selection: EditorSelection.range(from, to) });
  command({ state, dispatch: (tr) => (state = tr.state) });
  const doc = state.doc.toString();
  const { from: start, to: end } = state.selection.main;
  return start === end ? `${doc.slice(0, start)}|${doc.slice(start)}` : `${doc.slice(0, start)}«${doc.slice(start, end)}»${doc.slice(end)}`;
}

const link = "[plain](https://example.com/a)";

describe("formatting commands", () => {
  it("wraps a selection in bold, and takes the marks off again", () => {
    expect(after(toggleInline("**"), "a [word] b")).toBe("a **[word]** b");
    expect(after(toggleInline("**"), "a **[word]** b")).toBe("a [word] b");
    expect(after(toggleInline("**"), "a [**word**] b")).toBe("a [word] b");
  });

  it("leaves spaces at the edges of a selection outside the marks", () => {
    expect(after(toggleInline("**"), "a[ word ]b")).toBe("a **[word]** b");
  });

  it("puts empty marks at the cursor, ready to type between", () => {
    expect(after(toggleInline("*"), "a |b")).toBe("a *|*b");
  });

  it("tells italic marks from bold ones", () => {
    expect(after(toggleInline("*"), "**[word]**")).toBe("***[word]***");
    expect(after(toggleInline("*"), "***[word]***")).toBe("**[word]**");
    expect(after(toggleInline("**"), "***[word]***")).toBe("*[word]*");
    expect(after(toggleInline("*"), "*[word]*")).toBe("[word]");
  });

  it("wraps code in backticks", () => {
    expect(after(toggleInline("`"), "run [ls] now")).toBe("run `[ls]` now");
  });

  it("makes a link of the selection with the cursor where the address goes", () => {
    expect(after(insertLink, "see [the page] now")).toBe("see [the page](|) now");
    expect(after(insertLink, "see |now")).toBe("see [|]()now");
    expect(after(insertLink, "at [https://example.com] now")).toBe("at [|](https://example.com) now");
  });

  it("takes a link off again, keeping its words selected, whether its address is empty or filled", () => {
    // `[` and `]` round the words in what comes back mark the selection: the link's brackets are gone.
    expect(after(insertLink, "see [plain](|) now")).toBe("see [plain] now");
    expect(after(insertLink, "see [pl|ain](https://example.com) now")).toBe("see [plain] now");
    expect(after(insertLink, "see [plain](https://example.com|) now")).toBe("see [plain] now");
    expect(after(insertLink, "see [|]() now")).toBe("see | now");
    // Pressed twice, Link leaves the words as they were.
    let state = at("see [plain] now");
    for (let press = 0; press < 2; press++) insertLink({ state, dispatch: (tr) => (state = tr.state) });
    expect(state.doc.toString()).toBe("see plain now");
    expect(state.sliceDoc(state.selection.main.from, state.selection.main.to)).toBe("plain");
  });

  it.each([
    ["inside", `A [pl«ai»n](https://example.com/a) note`, "A «plain» note"],
    ["exact", `A «${link}» note`, "A «plain» note"],
    ["wider left", `«A ${link}» note`, "«A plain» note"],
    ["wider right", `A «${link} note»`, "A «plain note»"],
    ["wider both sides", `«A ${link} note»`, "«A plain note»"],
    ["partly over its left", `«A [pl»ain](https://example.com/a) note`, "«A plain» note"],
    ["partly over its right", `A [pl«ain](https://example.com/a) no»te`, "A «plain no»te"],
    ["ending inside its address", `«A [plain](htt»ps://example.com/a) note`, "«A plain» note"],
    ["starting inside its address", `A [plain](https://ex«ample.com/a) no»te`, "A «plain no»te"],
    ["over two links", "«[one](https://example.com/1) and [two](https://example.com/2)»", "«one and two»"],
    ["across lines", "«[one](https://example.com/1)\nand [two](https://example.com/2)»", "«one\nand two»"],
  ])("takes off every link a selection touches, never nesting or splitting one: %s", (_, before, expected) => {
    expect(across(insertLink, before)).toBe(expected);
  });

  it.each([
    ["ending inside a link's address", `«A [plain](htt»ps://example.com/a) note`, `**«A ${link}»** note`],
    ["partly over a link", `A [pl«ain](https://example.com/a) no»te`, `A **«${link} no»**te`],
    ["inside a link's words", `A [«plain»](https://example.com/a) note`, "A [**«plain»**](https://example.com/a) note"],
    ["ending inside the marks that open bold", "«A *»*bold** c", "**«A»** **bold** c"],
    ["starting inside the marks that close bold", "A **bold*«* c»", "A **bold** **«c»**"],
  ])("bolds a selection %s without splitting the marks or the link", (_, before, expected) => {
    expect(across(toggleInline("**"), before)).toBe(expected);
  });

  it("italicises a selection ending inside a link's address as the whole link", () => {
    expect(across(toggleInline("*"), `«A [plain](htt»ps://example.com/a) note`)).toBe(`*«A ${link}»* note`);
  });

  it("turns lines into a heading, a list, a checklist or a quote, and back", () => {
    expect(after(toggleBlock("heading"), "a |line")).toBe("## a |line");
    expect(after(toggleBlock("heading"), "# a |line")).toBe("a |line");
    expect(after(toggleBlock("list"), "[one\ntwo]")).toBe("- [one\n- two]");
    expect(after(toggleBlock("list"), "- [one\n- two]")).toBe("[one\ntwo]");
    expect(after(toggleBlock("checklist"), "buy |milk")).toBe("- [ ] buy |milk");
    expect(after(toggleBlock("quote"), "said |so")).toBe("> said |so");
    expect(after(toggleBlock("quote"), "> said |so")).toBe("said |so");
  });

  it("swaps one kind of line for another and keeps indentation", () => {
    expect(after(toggleBlock("list"), "## a |heading")).toBe("- a |heading");
    expect(after(toggleBlock("checklist"), "  - a |b")).toBe("  - [ ] a |b");
    expect(after(toggleBlock("heading"), "> a |b")).toBe("## a |b");
  });

  it("fences code around the lines, or opens an empty block", () => {
    expect(after(toggleBlock("code"), "|")).toBe("```\n|\n```");
    expect(after(toggleBlock("code"), "[let a\nlet b]")).toBe("```\n[let a\nlet b]\n```");
  });

  it("carries a list, a checklist, a numbered list or a quote onto the next line, and ends it on an empty item", () => {
    expect(after(continueMarkup, "- one|")).toBe("- one\n- |");
    expect(after(continueMarkup, "  * one|")).toBe("  * one\n  * |");
    expect(after(continueMarkup, "- [x] done|")).toBe("- [x] done\n- [ ] |");
    expect(after(continueMarkup, "9. nine|")).toBe("9. nine\n10. |");
    expect(after(continueMarkup, "> said|")).toBe("> said\n> |");
    expect(after(continueMarkup, "- one\n- |")).toBe("- one\n|");
    expect(after(continueMarkup, "plain|")).toBe("plain\n|");
    expect(after(continueMarkup, "- on|e")).toBe("- on\n- |e");
  });

  it("ticks and unticks a task", () => {
    let state = at("- [ ] open|");
    state = state.update(toggleTaskAt(state, 0)!).state;
    expect(state.doc.toString()).toBe("- [x] open");
    state = state.update(toggleTaskAt(state, 0)!).state;
    expect(state.doc.toString()).toBe("- [ ] open");
    expect(toggleTaskAt(at("plain|"), 0)).toBeNull();
  });

  it("says which formats the selection is in", () => {
    expect(activeFormats(at("a **b|c** d"))).toEqual(new Set(["bold"]));
    expect(activeFormats(at("*a [b](c|)*"))).toEqual(new Set(["italic", "link"]));
    expect(activeFormats(at("## a |b"))).toEqual(new Set(["heading"]));
    expect(activeFormats(at("- a |b"))).toEqual(new Set(["list"]));
    expect(activeFormats(at("> a |b"))).toEqual(new Set(["quote"]));
    expect(activeFormats(at("plain|"))).toEqual(new Set());
  });
});
