import { EditorSelection, type EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";

import { editorState } from "./setup";
import { blocks, closeSlash, matchingBlocks, moveSlash, pickBlock, slashOf } from "./slash";

/** Types `text` at the cursor, as the writer would. */
function type(state: EditorState, text: string): EditorState {
  for (const char of text) {
    state = state.update(state.replaceSelection(char), { userEvent: "input.type" }).state;
  }
  return state;
}

const open = (doc = "", at = doc.length) => editorState({ doc, selection: EditorSelection.cursor(at) });

describe("the slash menu", () => {
  it("offers five blocks, each with the Markdown it writes", () => {
    expect(blocks.map((block) => [block.label, block.mark])).toEqual([
      ["Heading", "##"],
      ["List", "-"],
      ["Checklist", "- [ ]"],
      ["Quote", ">"],
      ["Code", "```"],
    ]);
  });

  it("opens on a slash typed at the start of a line, and only there", () => {
    expect(slashOf(type(open(), "/"))).toMatchObject({ query: "", selected: 0 });
    expect(slashOf(type(open("first\n"), "/"))).not.toBeNull();
    expect(slashOf(type(open("  "), "/"))).not.toBeNull();
    expect(slashOf(type(open("a"), "/"))).toBeNull();
    expect(slashOf(type(open("https:/"), "/"))).toBeNull();
  });

  it("does not open for a slash pasted or put back by undo", () => {
    const state = open();
    expect(slashOf(state.update(state.replaceSelection("/"), { userEvent: "input.paste" }).state)).toBeNull();
  });

  it("narrows to the blocks that match what follows the slash", () => {
    const state = type(open(), "/che");
    expect(slashOf(state)).toMatchObject({ query: "che" });
    expect(matchingBlocks("che").map((block) => block.kind)).toEqual(["checklist"]);
    expect(matchingBlocks("todo").map((block) => block.kind)).toEqual(["checklist"]);
    expect(matchingBlocks("").length).toBe(5);
  });

  it("closes on a space, on no match, on Escape, and when the slash is deleted", () => {
    expect(slashOf(type(open(), "/ "))).toBeNull();
    expect(slashOf(type(open(), "/zzz"))).toBeNull();
    const opened = type(open(), "/");
    expect(slashOf(opened.update({ effects: closeSlash.of(null) }).state)).toBeNull();
    expect(slashOf(opened.update({ changes: { from: 0, to: 1 } }).state)).toBeNull();
  });

  it("closes when the cursor leaves it", () => {
    const opened = type(open("above\n"), "/");
    expect(slashOf(opened.update({ selection: EditorSelection.cursor(0) }).state)).toBeNull();
  });

  it("moves the choice with the arrow keys, round the ends", () => {
    let state = type(open(), "/");
    state = state.update({ effects: moveSlash.of(1) }).state;
    expect(slashOf(state)?.selected).toBe(1);
    state = state.update({ effects: moveSlash.of(-2) }).state;
    expect(slashOf(state)?.selected).toBe(4);
  });

  it("puts the block's Markdown in place of what was typed", () => {
    const cases: [string, string, string][] = [
      ["heading", "/hea", "## "],
      ["list", "/", "- "],
      ["checklist", "/to", "- [ ] "],
      ["quote", "/q", "> "],
      ["code", "/c", "```\n\n```"],
    ];
    for (const [kind, typed, written] of cases) {
      const state = type(open(), typed);
      const picked = state.update(pickBlock(state, kind as (typeof blocks)[number]["kind"])).state;
      expect(picked.doc.toString()).toBe(written);
      expect(slashOf(picked)).toBeNull();
    }
    const code = type(open(), "/c");
    expect(code.update(pickBlock(code, "code")).state.selection.main.head).toBe(4);
  });

  it("keeps the words after the slash on the line it turns into a block", () => {
    const state = type(open(" rest", 0), "/");
    expect(state.update(pickBlock(state, "quote")).state.doc.toString()).toBe(">  rest");
  });
});
