import { deleteCharBackward, deleteCharForward, undo } from "@codemirror/commands";
import { ensureSyntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState } from "@codemirror/state";
import { EditorView, type Decoration } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { embedsMax, type EmbedFile } from "@/lib/vault/embeds";

import {
  embeddedImages,
  embedField,
  findEmbeds,
  foundEffect,
  ImageWidget,
  lookPause,
  MissingWidget,
  renewAfter,
  type EmbedSource,
} from "./embeds";
import { forgetEmbeds, rememberEmbeds } from "./embed-cache";
import { editorState } from "./setup";

const file = (target: string, id = target, url = `https://signed/${id}`): EmbedFile => ({ target, id, url, width: 800, height: 400 });

const never: EmbedSource = { scope: "never", resolve: () => new Promise(() => {}) };

function stateOf(doc: string, cursor = doc.length, from: EmbedSource = never) {
  return editorState({ doc, selection: EditorSelection.cursor(cursor), extensions: embeddedImages(from) });
}

function found(state: EditorState, files: [string, EmbedFile | null][]) {
  return state.update({ effects: foundEffect.of(new Map(files)) }).state;
}

/** What shows: the text with hidden spans taken out, and each widget under its line as [kind: detail]. */
function seen(state: EditorState) {
  const doc = state.doc.toString();
  const hidden: [number, number][] = [];
  const widgets: { at: number; widget: ImageWidget | MissingWidget }[] = [];
  state.field(embedField).decorations.between(0, doc.length, (from, to, value: Decoration) => {
    const widget = value.spec.widget as ImageWidget | MissingWidget | undefined;
    if (widget) widgets.push({ at: from, widget });
    else hidden.push([from, to]);
  });
  let text = "";
  let at = 0;
  for (const [from, to] of hidden) {
    text += doc.slice(at, from);
    at = to;
  }
  text += doc.slice(at);
  return {
    text,
    widgets: widgets.map(({ at, widget }) =>
      widget instanceof ImageWidget ? `${at} image ${widget.file.id} ${widget.drawnWidth} ${widget.alt}` : `${at} missing ${widget.name}`,
    ),
  };
}

/** The editor's focus, as the view gives it when the writer moves into or out of it. */
function focused(state: EditorState, on: boolean) {
  // The live preview's focus is set by the view; a state is given it as the view would.
  const effect = state.facet(EditorView.focusChangeEffect)[0](state, on);
  return state.update({ effects: effect ? [effect] : [] }).state;
}

describe("finding embeds", () => {
  it("finds wikilink and Markdown image embeds with their widths, and leaves code, remote images, notes and videos alone", () => {
    const doc = [
      "![[a.png]] and ![[img/b.png|300]]",
      "![A chart](<c d.png>) ![](e%20f.webp)",
      "`![[code.png]]`",
      "```",
      "![[fenced.png]]",
      "```",
      "![](https://example.com/g.png) ![[Note]] ![[clip.mp4]]",
    ].join("\n");
    const embeds = findEmbeds(stateOf(doc));
    expect(embeds.map(({ target, width, alt }) => [target, width, alt])).toEqual([
      ["a.png", null, null],
      ["img/b.png", 300, null],
      ["c d.png", null, "A chart"],
      ["e f.webp", null, null],
    ]);
    expect(embeds[1]).toMatchObject({ from: 15, to: 33, lineFrom: 0, lineTo: 33 });
  });

  it("finds the embeds of a 500,000-character note in under 5 ms", () => {
    const paragraph = "Words and more words to fill the note, with a [link](x.md) now and then.\n\n";
    const block = paragraph.repeat(660) + "![[a.png]]\n\n";
    const doc = block.repeat(Math.ceil(500_000 / block.length)).slice(0, 500_000);
    const opened = stateOf(doc);
    // Parsed to the end, as the editor's background parse leaves it.
    expect(ensureSyntaxTree(opened, opened.doc.length, 10_000)?.length).toBe(doc.length);
    const state = opened.update({}).state;
    expect(findEmbeds(state)).toHaveLength(10);
    const times: number[] = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      findEmbeds(state);
      times.push(performance.now() - start);
    }
    // About 1 ms on a laptop; the bound leaves room for a slow test machine.
    expect(times.sort((a, b) => a - b)[10]).toBeLessThan(5);
  });
});

describe("embedded images in place", () => {
  it("shows an embed as typed until it has been looked for", () => {
    const state = stateOf("Before\n![[a.png]]\nAfter", 0);
    expect(seen(state)).toEqual({ text: "Before\n![[a.png]]\nAfter", widgets: [] });
  });

  it("draws a found image under its line and hides its text while the cursor is off the line", () => {
    const state = found(stateOf("Before\n![[a.png|300]]\nAfter", 0), [["a.png", file("a.png", "f1")]]);
    expect(seen(state)).toEqual({ text: "Before\n\nAfter", widgets: ["22 image f1 300 a.png"] });
  });

  it("shows the text with the cursor on the line, the image staying under it", () => {
    const state = focused(found(stateOf("Before\n![[a.png]]\nAfter", 9), [["a.png", file("a.png", "f1")]]), true);
    expect(seen(state)).toEqual({ text: "Before\n![[a.png]]\nAfter", widgets: ["18 image f1 800 a.png"] });
    const away = state.update({ selection: { anchor: 0 } }).state;
    expect(seen(away).text).toBe("Before\n\nAfter");
    // Away from the editor, the cursor's line hides its text too.
    expect(seen(focused(state, false)).text).toBe("Before\n\nAfter");
  });

  it("says quietly, in place, that a file is not in Hone", () => {
    const state = found(stateOf("![](img/x%20y.png)\n", 19), [["img/x y.png", null]]);
    expect(seen(state)).toEqual({ text: "\n", widgets: ["19 missing x y.png"] });
  });

  it("keeps the image when its address is renewed: the widget is the same file", () => {
    const first = new ImageWidget(file("a.png", "f1", "https://signed/old"), null, "a");
    expect(first.eq(new ImageWidget(file("a.png", "f1", "https://signed/new"), null, "a"))).toBe(true);
    expect(first.eq(new ImageWidget(file("a.png", "f2"), null, "a"))).toBe(false);
    expect(first.eq(new ImageWidget(file("a.png", "f1"), 300, "a"))).toBe(false);
  });

  it("keeps the image's room before it loads, at the width asked for or its own", () => {
    expect(new ImageWidget(file("a.png"), 300, "a").estimatedHeight).toBe(150);
    expect(new ImageWidget(file("a.png"), null, "a").estimatedHeight).toBe(320);
    expect(new ImageWidget({ ...file("a.png"), width: null, height: null }, null, "a").estimatedHeight).toBe(-1);
    const image = new ImageWidget(file("a.png"), 300, "A chart").toDOM(new EditorView({ doc: "" })).querySelector("img")!;
    expect([image.getAttribute("width"), image.getAttribute("height"), image.style.aspectRatio, image.style.width, image.alt]).toEqual([
      "800",
      "400",
      "800 / 400",
      "300px",
      "A chart",
    ]);
  });
});

describe("typing on an embed's line, with its image drawn", () => {
  const files: [string, EmbedFile | null][] = [
    ["pic.png", file("pic.png")],
    ["assets/other.png", file("assets/other.png")],
  ];

  /**
   * Keys typed one at a time as the browser types them: into the text on
   * screen, which the editor then reads back. With `from` before `to`, the
   * selection between them is typed over first.
   */
  function typed(doc: string, from: number, to: number, keys: string, shown: boolean) {
    const state = editorState({ doc, selection: EditorSelection.single(from, to), extensions: shown ? embeddedImages(never) : [] });
    const view = new EditorView({ state: shown ? focused(found(state, files), true) : state, parent: document.body });
    if (shown) expect(view.dom.querySelectorAll(".cm-embed")).not.toHaveLength(0);
    let at = from;
    for (const [i, key] of [...keys].entries()) {
      const range = document.createRange();
      const start = view.domAtPos(at);
      range.setStart(start.node, start.offset);
      const end = view.domAtPos(i === 0 ? to : at);
      range.setEnd(end.node, end.offset);
      range.deleteContents();
      range.insertNode(document.createTextNode(key));
      (view as unknown as { observer: { flush(): void } }).observer.flush();
      at += 1;
    }
    const text = view.state.doc.toString();
    view.destroy();
    return text;
  }

  // The evaluator's notes: an embed at the start, in the middle, twice on a line, in a list, and last.
  it.each([
    ["in the middle", "Opening line.\n\nWords before ![[pic.png|300]] and words after.\n\nNext paragraph.\n", 20, 20, "abc"],
    ["after the embed", "Opening line.\n\nWords before ![[pic.png|300]] and words after.\n\nNext paragraph.\n", 45, 45, "Z"],
    ["over a selection", "Top line.\n\nOne ![[pic.png]] two ![](assets/other.png) three.\n\nTail line.\n", 13, 29, "X"],
    ["at the start", "![[pic.png]] after\nNext\n", 13, 13, "ab"],
    ["in a list", "- ![[pic.png]] item\n- next\n", 15, 15, "ab"],
    ["the last characters", "Words ![[pic.png]]", 2, 2, "ab"],
  ])("%s: keeps every line break, as plain text would", (_, doc, from, to, keys) => {
    expect(typed(doc, from, to, keys, true)).toBe(typed(doc, from, to, keys, false));
  });
});

describe("editing next to a hidden embed", () => {
  let view: EditorView;
  afterEach(() => view.destroy());

  function viewOf(doc: string, cursor: number) {
    view = new EditorView({ state: found(stateOf(doc, cursor), [["a.png", file("a.png")]]) });
    return view;
  }

  it("one Backspace after it takes only the line break, which shows its text, and undo puts the break back", () => {
    const doc = "![[a.png]]\nNext";
    viewOf(doc, 11);
    deleteCharBackward(view);
    expect(view.state.doc.toString()).toBe("![[a.png]]Next");
    undo(view);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it("one Delete before it takes only the line break, and undo puts it back", () => {
    const doc = "Before\n![[a.png]]";
    viewOf(doc, 6);
    deleteCharForward(view);
    expect(view.state.doc.toString()).toBe("Before![[a.png]]");
    undo(view);
    expect(view.state.doc.toString()).toBe(doc);
  });

  it("pressing the image puts the cursor on its line", () => {
    viewOf("Before\n![[a.png]]\nAfter", 0);
    const widget = view.dom.querySelector(".cm-embed")!;
    widget.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(view.state.selection.main.head).toBe(17);
  });
});

describe("looking embeds up", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    forgetEmbeds();
  });
  afterEach(() => vi.useRealTimers());

  it("looks up the embeds as the editor opens, and a new one after a pause in typing", async () => {
    const resolve = vi.fn(async (targets: string[]) => targets.filter((target) => target !== "gone.png").map((target) => file(target)));
    const view = new EditorView({ state: stateOf("![[a.png]] ![[gone.png]]\n", 0, { scope: "note", resolve }) });
    expect(resolve).toHaveBeenCalledWith(["a.png", "gone.png"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen(view.state).widgets).toEqual(["25 image a.png 800 a.png", "25 missing gone.png"]);

    view.dispatch({ changes: { from: view.state.doc.length, insert: "![[b.png]]" } });
    await vi.advanceTimersByTimeAsync(lookPause - 1);
    expect(resolve).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(resolve).toHaveBeenLastCalledWith(["b.png"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen(view.state).widgets).toContain("35 image b.png 800 b.png");

    // A field opened again on the same note draws what is known at once, and asks again for what was not in Hone, in case it came in since.
    const again = new EditorView({ state: stateOf("![[a.png]] ![[gone.png]]", 0, { scope: "note", resolve }) });
    expect(seen(again.state).widgets).toEqual(["24 image a.png 800 a.png", "24 missing gone.png"]);
    expect(resolve).toHaveBeenLastCalledWith(["gone.png"]);
    expect(resolve).toHaveBeenCalledTimes(3);
    view.destroy();
    again.destroy();
  });

  it("draws what the page sent with the note from the editor's first state, so nothing below moves when the lookup answers", async () => {
    const resolve = vi.fn<EmbedSource["resolve"]>(async () => [file("a.png", "f1")]);
    const opened = { targets: ["a.png", "gone.png"], files: [file("a.png", "f1")], signedAt: Date.now() };
    const view = new EditorView({ state: stateOf("![[a.png|300]]\n![[gone.png]]\nTail", 0, { scope: "page", resolve, opened }) });
    const first = seen(view.state);
    expect(first.widgets).toEqual(["15 image f1 300 a.png", "29 missing gone.png"]);
    // Only the one not in Hone is asked for again; its answer changes nothing drawn.
    expect(resolve).toHaveBeenCalledWith(["gone.png"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(seen(view.state).widgets).toEqual(first.widgets);
    view.destroy();

    // The same from a capture's page, which hands them over before the editor is made.
    rememberEmbeds("capture", ["b.png"], [file("b.png", "f2")], Date.now());
    const capture = new EditorView({ state: stateOf("![[b.png]]", 0, { scope: "capture", resolve }) });
    expect(seen(capture.state).widgets).toEqual(["10 image f2 800 b.png"]);
    capture.destroy();

    // An older answer, such as a page kept for Back, does not replace a newer one; one too old to show is looked up.
    rememberEmbeds("capture", ["b.png"], [file("b.png", "stale")], Date.now() - renewAfter);
    const back = new EditorView({ state: stateOf("![[b.png]]", 0, { scope: "capture", resolve }) });
    expect(seen(back.state).widgets).toEqual(["10 image f2 800 b.png"]);
    back.destroy();
    forgetEmbeds();
    const old = { targets: ["c.png"], files: [file("c.png")], signedAt: Date.now() - renewAfter };
    const late = new EditorView({ state: stateOf("![[c.png]]", 0, { scope: "late", resolve, opened: old }) });
    expect(seen(late.state).widgets).toEqual([]);
    expect(resolve).toHaveBeenLastCalledWith(["c.png"]);
    late.destroy();
  });

  it("draws an image after a line live preview partly hides: a heading, a list item, a quote", () => {
    for (const next of ["# Heading", "- item", "> quote"]) {
      const view = new EditorView({ state: found(stateOf(`![[a.png]]\n${next}\nTail`, 0), [["a.png", file("a.png")]]) });
      expect(view.dom.querySelectorAll(".cm-embed"), next).toHaveLength(1);
      view.destroy();
    }
  });

  it("renews the addresses before they run out, and looks again after a failed lookup", async () => {
    const resolve = vi.fn<EmbedSource["resolve"]>().mockRejectedValueOnce(new Error("offline"));
    resolve.mockImplementation(async (targets) => targets.map((target) => file(target)));
    const view = new EditorView({ state: stateOf("![[a.png]]", 0, { scope: "renew", resolve }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen(view.state).widgets).toEqual([]);

    view.dispatch({ changes: { from: 0, insert: " " } });
    await vi.advanceTimersByTimeAsync(lookPause);
    expect(seen(view.state).widgets).toEqual(["11 image a.png 800 a.png"]);

    await vi.advanceTimersByTimeAsync(renewAfter);
    expect(resolve).toHaveBeenLastCalledWith(["a.png"]);
    expect(resolve).toHaveBeenCalledTimes(3);
    view.destroy();

    // A field opened later with those addresses renews them when they were due, not a full term after it opened.
    await vi.advanceTimersByTimeAsync(renewAfter / 2);
    const later = new EditorView({ state: stateOf("![[a.png]]", 0, { scope: "renew", resolve }) });
    expect(resolve).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(renewAfter / 2);
    expect(resolve).toHaveBeenCalledTimes(4);
    later.destroy();
  });

  it("asks for many embeds a few at a time", async () => {
    const resolve = vi.fn<EmbedSource["resolve"]>(async () => []);
    const doc = Array.from({ length: embedsMax + 1 }, (_, i) => `![[${i}.png]]`).join("\n");
    const view = new EditorView({ state: stateOf(doc, 0, { scope: "many", resolve }) });
    expect(resolve.mock.calls.map(([targets]) => targets.length)).toEqual([embedsMax, 1]);
    view.destroy();
  });
});
