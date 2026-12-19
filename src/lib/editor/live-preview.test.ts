import { EditorSelection } from "@codemirror/state";
import type { Decoration } from "@codemirror/view";
import { describe, expect, it } from "vitest";

import { previewDecorations } from "./live-preview";
import { editorState } from "./setup";

/**
 * What the writer sees: the text with hidden marks taken out, a bullet as •,
 * a checkbox as ☐ or ☑, and the classes on each line and span.
 */
function seen(doc: string, cursor?: number | [number, number], focused = true) {
  const selection =
    cursor === undefined
      ? EditorSelection.cursor(doc.length)
      : typeof cursor === "number"
        ? EditorSelection.cursor(cursor)
        : EditorSelection.range(cursor[0], cursor[1]);
  const state = editorState({ doc, selection });
  const decorations = previewDecorations(state, focused);
  const hidden: [number, number, string][] = [];
  const lineClasses = new Map<number, string[]>();
  const lineStyles = new Map<number, string>();
  const labels: string[] = [];
  const spans: { text: string; cls: string }[] = [];
  decorations.between(0, doc.length, (from, to, value: Decoration) => {
    const spec = value.spec as { class?: string; attributes?: { style?: string }; widget?: { mark?: string; label?: string } };
    if (from === to && (spec.class || spec.attributes)) {
      const line = state.doc.lineAt(from).number;
      if (spec.class) lineClasses.set(line, [...(lineClasses.get(line) ?? []), ...spec.class.split(" ")]);
      if (spec.attributes?.style) lineStyles.set(line, spec.attributes.style);
    } else if (value.point) {
      hidden.push([from, to, spec.widget?.mark ?? ""]);
      if (spec.widget?.label) labels.push(spec.widget.label);
    }
    else if (spec.class) spans.push({ text: doc.slice(from, to), cls: spec.class });
  });
  let text = "";
  let at = 0;
  for (const [from, to, mark] of hidden.sort((a, b) => a[0] - b[0])) {
    text += doc.slice(at, from) + mark;
    at = to;
  }
  text += doc.slice(at);
  return { text, lineClasses, lineStyles, spans, labels };
}

describe("live preview", () => {
  it("shows a heading at its size without its marks, and the marks again once the cursor is on its line", () => {
    const doc = "# Big\n\n## Smaller\nplain";
    const away = seen(doc, doc.length);
    expect(away.text).toBe("Big\n\nSmaller\nplain");
    expect(away.lineClasses.get(1)).toContain("cm-h1");
    expect(away.lineClasses.get(3)).toContain("cm-h2");
    const on = seen(doc, 4);
    expect(on.text).toBe("# Big\n\nSmaller\nplain");
    expect(on.spans).toContainEqual({ text: "#", cls: "cm-md-mark" });
  });

  it("shows bold, italic, struck and code spans without their marks, and the marks again with the cursor inside", () => {
    const doc = "a **bold** b *it* c ~~gone~~ d `code` e";
    const away = seen(doc, 0);
    expect(away.text).toBe("a bold b it c gone d code e");
    expect(away.spans).toEqual(
      expect.arrayContaining([
        { text: "**bold**", cls: "cm-strong" },
        { text: "*it*", cls: "cm-em" },
        { text: "~~gone~~", cls: "cm-strike" },
        { text: "`code`", cls: "cm-code" },
      ]),
    );
    expect(seen(doc, doc.indexOf("bold") + 2).text).toBe("a **bold** b it c gone d code e");
    expect(seen(doc, doc.indexOf("it*")).text).toBe("a bold b *it* c gone d code e");
    expect(seen(doc, doc.indexOf("`code`")).text).toBe("a bold b it c gone d `code` e");
  });

  it("shows a link as its words, and its address again with the cursor in it", () => {
    const doc = "see [the page](https://example.com) now";
    const away = seen(doc, 0);
    expect(away.text).toBe("see the page now");
    expect(away.spans).toContainEqual({ text: "the page", cls: "cm-link" });
    expect(seen(doc, doc.indexOf("page")).text).toBe(doc);
  });

  it("leaves wikilinks, bare addresses and references as typed", () => {
    const doc = "[[Habits]] and [[a|b]] https://example.com [ref]";
    expect(seen(doc, 0).text).toBe(doc);
  });

  it("draws bullets in place of list marks, and the mark again with the cursor on it", () => {
    const doc = "- one\n* two\n  - nested\n1. first";
    const away = seen(doc, doc.length);
    expect(away.text).toBe("• one\n• two\n• nested\n1. first");
    expect(away.spans).toContainEqual({ text: "1. ", cls: "cm-list-marker cm-list-number" });
    expect(seen(doc, 0).text).toBe("- one\n• two\n• nested\n1. first");
  });

  it("hangs a list item's wrapped lines under its words, and sets each level in by a step, for bullets, numbers and tasks", () => {
    const doc = "- one\n  - nested\n    - [ ] deeper\n\n10. tenth\n    1. under it";
    const away = seen(doc, doc.length);
    for (const line of [1, 2, 3, 5, 6]) expect(away.lineClasses.get(line)).toContain("cm-list-line");
    expect(away.lineStyles.get(1)).toBe("--list-depth: 0; --list-marker: 1.5em");
    expect(away.lineStyles.get(2)).toBe("--list-depth: 1; --list-marker: 1.5em");
    expect(away.lineStyles.get(3)).toBe("--list-depth: 2; --list-marker: 1.5em");
    // A number's mark is as wide as its digits, its point and the gap a bullet has.
    expect(away.lineStyles.get(5)).toBe("--list-depth: 0; --list-marker: calc(2ch + 0.65em)");
    expect(away.lineStyles.get(6)).toBe("--list-depth: 1; --list-marker: calc(1ch + 0.65em)");
    // The indent is drawn by the step, not by the spaces typed.
    expect(away.text).toBe("• one\n• nested\n☐ deeper\n\n10. tenth\n1. under it");
  });

  it("draws a checkbox for a task, ticked when done, named by its words, and the marks again with the cursor on them", () => {
    const doc = "- [ ] open\n- [x] done";
    const away = seen(doc, 0 + doc.length);
    expect(away.text).toBe("☐ open\n☑ done");
    expect(away.labels).toEqual(["open", "done"]);
    expect(away.spans).toContainEqual({ text: "done", cls: "cm-task-done" });
    expect(seen(doc, 3).text).toBe("- [ ] open\n☑ done");
  });

  it("shows every mark rendered while the editor is not focused, wherever the cursor was left", () => {
    const doc = "# Big\n**bold** and [a link](https://example.com)\n- [ ] task\n> quoted";
    expect(seen(doc, 2, false).text).toBe("Big\nbold and a link\n☐ task\nquoted");
    expect(seen(doc, [0, doc.length], false).text).toBe("Big\nbold and a link\n☐ task\nquoted");
  });

  it("draws a bar beside a quote without its marks, and the marks again with the cursor on its line", () => {
    const doc = "> quoted\n> more\n\nafter";
    const away = seen(doc, doc.length);
    expect(away.text).toBe("quoted\nmore\n\nafter");
    expect(away.lineClasses.get(1)).toContain("cm-quote");
    expect(away.lineClasses.get(2)).toContain("cm-quote");
    expect(seen(doc, 12).text).toBe("quoted\n> more\n\nafter");
  });

  it("sets a fenced block in code type and keeps its fences", () => {
    const doc = "```js\nlet a = 1\n```\nafter";
    const away = seen(doc, doc.length);
    expect(away.text).toBe(doc);
    for (const line of [1, 2, 3]) expect(away.lineClasses.get(line)).toContain("cm-codeblock");
    expect(away.lineClasses.get(4)).toBeUndefined();
  });

  it("shows marks for every span a selection touches", () => {
    const doc = "**a** and *b* and `c`";
    expect(seen(doc, [0, doc.length]).text).toBe(doc);
  });

  it("hides a carriage return at a line's end, so a note from Windows reads as typed", () => {
    expect(seen("one\r\ntwo", 0).text).toBe("one\ntwo");
  });

  it("never hides a line break, which the editor cannot draw from what is on screen", () => {
    const doc = "[see](\nhttps://example.com) and [more](https://example.com\n\"A title\")";
    const state = editorState({ doc, selection: EditorSelection.cursor(0) });
    previewDecorations(state, false).between(0, doc.length, (from, to, value) => {
      if (value.point) expect(doc.slice(from, to)).not.toContain("\n");
    });
    expect(seen(doc, 0, false).text).toBe("see\n and more\n");
  });

  it("draws only the part of a long note on screen, so typing in 500,000 characters stays quick", () => {
    const block = "## Point\n\n**Bold** words and a [link](https://example.com).\r\n\n```\ncode\n```\n\n";
    const doc = block.repeat(Math.ceil(500_000 / block.length));
    const state = editorState({ doc, selection: EditorSelection.cursor(0) });
    const screen = { from: 250_000, to: 252_000 };
    const ends: number[] = [];
    previewDecorations(state, true, screen).between(0, doc.length, (from, to) => {
      ends.push(from, to);
    });
    expect(ends.length).toBeGreaterThan(0);
    const lines = { from: state.doc.lineAt(screen.from).from, to: state.doc.lineAt(screen.to).to };
    for (const end of ends) {
      expect(end).toBeGreaterThanOrEqual(lines.from);
      expect(end).toBeLessThanOrEqual(lines.to);
    }
  });
});
