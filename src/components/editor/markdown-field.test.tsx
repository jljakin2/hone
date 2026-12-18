import type { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { typeIntoCapture } from "@/components/inbox/editable";
import { Button } from "@/components/ui/button";
import { stubMatchMedia } from "@/test/match-media";

// The editor loads only when a test lets it, so the swap from the textarea can be watched.
const gate = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let loaded: typeof import("./live-editor") | null = null;
  let release = () => {};
  let ready = new Promise<void>((resolve) => (release = resolve));
  return {
    listeners,
    loaded: () => loaded,
    async load() {
      await ready;
      loaded ??= await import("./live-editor");
      for (const listener of listeners) listener();
      return loaded;
    },
    release: () => release(),
    reset() {
      loaded = null;
      ready = new Promise<void>((resolve) => (release = resolve));
    },
  };
});
vi.mock("./load", () => ({
  loadEditor: gate.load,
  loadedEditor: gate.loaded,
  onEditorLoaded(listener: () => void) {
    gate.listeners.add(listener);
    return () => gate.listeners.delete(listener);
  },
  warmEditor: () => () => {},
}));

const { MarkdownField, storedOffset } = await import("./markdown-field");
const { SidebarProvider, useSidebar } = await import("@/components/ui/sidebar");
const { tools } = await import("./editor-chrome");

const changes = vi.fn();

/** A field as a page holds one: its value in state, each change reported. */
function Field({ initial = "", id = "capture", label = "New capture", ...props }: { initial?: string; id?: string; label?: string; onPasteFiles?(files: File[]): void; phoneBar?: "fixed" | "inline" }) {
  const [value, setValue] = useState(initial);
  return (
    <MarkdownField
      id={id}
      label={label}
      value={value}
      variant="sheet"
      onChange={(next) => {
        changes(next);
        setValue(next);
      }}
      {...props}
    />
  );
}

async function load() {
  await act(async () => {
    gate.release();
    await gate.load();
  });
}

/** The editor's view, from its content element, the textbox the writer types in. */
function viewOf(label = "New capture"): EditorView {
  return viewFrom(screen.getByRole("textbox", { name: label }));
}

let viewFrom: (element: HTMLElement) => EditorView;

beforeAll(async () => {
  const { EditorView } = await import("@codemirror/view");
  viewFrom = (element) => EditorView.findFromDOM(element)!;
  // jsdom lays nothing out; the toolbar and menu place themselves from these.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
  gate.reset();
  changes.mockReset();
  stubMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Markdown field", () => {
  it("is the plain textarea until the editor loads, then the editor in its place with the same words, selection and cursor", async () => {
    render(<Field initial={"# Title\r\n\r\nwords"} />);
    const area = screen.getByRole("textbox", { name: "New capture" }) as HTMLTextAreaElement;
    expect(area.tagName).toBe("TEXTAREA");
    area.focus();
    fireEvent.change(area, { target: { value: "# Title\n\nwords typed" } });
    area.setSelectionRange(9, 14);
    await load();
    const field = screen.getByRole("textbox", { name: "New capture" });
    expect(field.tagName).not.toBe("TEXTAREA");
    expect(field.id).toBe("capture");
    expect(document.activeElement).toBe(field);
    const view = viewOf();
    expect(view.state.doc.toString()).toBe("# Title\n\nwords typed");
    expect([view.state.selection.main.from, view.state.selection.main.to]).toEqual([9, 14]);
  });

  it("loses no key in the swap: what the textarea held, and every key after, is in the editor", async () => {
    render(<Field />);
    const area = screen.getByRole("textbox", { name: "New capture" }) as HTMLTextAreaElement;
    area.focus();
    typeIntoCapture("Typed before ");
    expect(area.value).toBe("Typed before ");
    await load();
    typeIntoCapture("and after");
    expect(viewOf().state.doc.toString()).toBe("Typed before and after");
    expect(changes).toHaveBeenLastCalledWith("Typed before and after");
  });

  it("maps a cursor in a note with Windows line endings to the same place in the stored text", () => {
    expect(storedOffset("a\r\nb", 2)).toBe(3);
    expect(storedOffset("a\nb", 2)).toBe(2);
    expect(storedOffset("a\r\n", 5)).toBe(3);
  });

  it("waits for an IME composition, and for a mouse selecting, to end before it takes the textarea's place", async () => {
    render(<Field initial="漢" />);
    const area = screen.getByRole("textbox", { name: "New capture" });
    area.focus();
    fireEvent.compositionStart(area);
    fireEvent.pointerDown(area);
    await load();
    expect(screen.getByRole("textbox", { name: "New capture" }).tagName).toBe("TEXTAREA");
    act(() => void fireEvent.compositionEnd(area));
    expect(screen.getByRole("textbox", { name: "New capture" }).tagName).toBe("TEXTAREA");
    act(() => void fireEvent.pointerUp(window));
    expect(screen.getByRole("textbox", { name: "New capture" }).tagName).not.toBe("TEXTAREA");
  });

  it("is the editor from its first frame once the editor has loaded, keeping the stored text byte for byte", async () => {
    await load();
    render(<Field initial={"one\r\ntwo  \n\t- three"} />);
    expect(screen.getByRole("textbox", { name: "New capture" }).tagName).not.toBe("TEXTAREA");
    expect(viewOf().state.doc.toString()).toBe("one\r\ntwo  \n\t- three");
    expect(screen.getByRole("textbox", { name: "New capture" }).getAttribute("spellcheck")).toBe("true");
  });

  it("hydrates as the textarea the server drew, even when the editor has loaded first, then takes the editor", async () => {
    const html = renderToString(<Field initial="server words" />);
    await load();
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const mismatches: unknown[] = [];
    const root = await act(async () => hydrateRoot(container, <Field initial="server words" />, { onRecoverableError: (error) => mismatches.push(error) }));
    expect(mismatches).toEqual([]);
    expect(screen.getByRole("textbox", { name: "New capture" }).tagName).not.toBe("TEXTAREA");
    expect(viewOf().state.doc.toString()).toBe("server words");
    act(() => root.unmount());
    container.remove();
  });

  it("takes words the page puts in, such as a kept copy, without handing them back as typed", async () => {
    await load();
    function Restored() {
      const [value, setValue] = useState("old");
      return (
        <>
          <Button type="button" onClick={() => setValue("kept copy")}>
            restore
          </Button>
          <MarkdownField label="Body" value={value} variant="bare" onChange={changes} />
        </>
      );
    }
    render(<Restored />);
    fireEvent.click(screen.getByRole("button", { name: "restore" }));
    expect(viewOf("Body").state.doc.toString()).toBe("kept copy");
    expect(changes).not.toHaveBeenCalled();
  });

  it("gives pasted images to the page", async () => {
    await load();
    const pasted = vi.fn();
    render(<Field onPasteFiles={pasted} />);
    const image = new File(["x"], "a.png", { type: "image/png" });
    fireEvent.paste(screen.getByRole("textbox", { name: "New capture" }), { clipboardData: { files: [image], getData: () => "" } });
    expect(pasted).toHaveBeenCalledWith([image]);
  });
});

describe("formatting", () => {
  /** Selects `text` in the field, with the cursor in it. */
  function select(text: string) {
    const view = viewOf();
    const from = view.state.doc.toString().indexOf(text);
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: from, head: from + text.length } });
    });
  }

  it("offers bold, italic, link, heading, list and quote for a selection, and nothing without one", async () => {
    await load();
    render(<Field initial="some words here" />);
    expect(screen.queryByRole("toolbar")).toBeNull();
    select("words");
    const bar = screen.getByRole("toolbar", { name: "Formatting" });
    expect(within(bar).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
      "Bold",
      "Italic",
      "Link",
      "Heading",
      "List",
      "Quote",
    ]);
    expect(tools.flat().map((tool) => tool.label)).toEqual(["Bold", "Italic", "Link", "Heading", "List", "Quote"]);
  });

  it("formats from the toolbar, keeping the cursor in the words, and shows what is on", async () => {
    await load();
    render(<Field initial="some words here" />);
    select("words");
    const bar = screen.getByRole("toolbar", { name: "Formatting" });
    fireEvent.mouseDown(within(bar).getByRole("button", { name: "Bold" }));
    fireEvent.click(within(bar).getByRole("button", { name: "Bold" }));
    expect(changes).toHaveBeenLastCalledWith("some **words** here");
    expect(within(screen.getByRole("toolbar")).getByRole("button", { name: "Bold" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Quote" }));
    expect(changes).toHaveBeenLastCalledWith("> some **words** here");
  });

  it("sits over the keyboard on a phone, with buttons a thumb can hit, or at the field's foot in the capture", async () => {
    stubMatchMedia(true);
    await load();
    const { unmount } = render(<Field initial="some words here" phoneBar="fixed" />);
    select("words");
    const bar = screen.getByRole("toolbar", { name: "Formatting" });
    expect(bar.dataset.placement).toBe("fixed");
    for (const button of within(bar).getAllByRole("button")) expect(button.className).toContain("size-11");
    unmount();
    render(<Field initial="some words here" phoneBar="inline" />);
    select("words");
    expect(screen.getByRole("toolbar", { name: "Formatting" }).dataset.placement).toBe("inline");
  });

  it("on a phone, counts the bar over the keyboard as covering the words, and brings the selection out from under it", async () => {
    stubMatchMedia(true);
    const { EditorView } = await import("@codemirror/view");
    const scrolled = vi.spyOn(EditorView, "scrollIntoView");
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.getAttribute("role") === "toolbar" ? new DOMRect(0, 600, 390, 44) : new DOMRect();
    });
    try {
      await load();
      render(<Field initial="some words here" phoneBar="fixed" />);
      const view = viewOf();
      const covered = () => view.state.facet(EditorView.coveredMargins).map((cover) => cover(view)).filter(Boolean);
      expect(covered()).toEqual([]);
      select("words");
      expect(covered()).toEqual([expect.objectContaining({ bottom: 600 })]);
      await waitFor(() => expect(scrolled).toHaveBeenCalledWith(view.state.selection.main.head, { y: "nearest" }));
    } finally {
      scrolled.mockRestore();
      rect.mockRestore();
    }
  });

  it("scrolls a paragraph taller than the room between the header and the keyboard's bar so the cursor stays above the bar", async () => {
    const { caretScroll } = await import("./live-editor");
    // A phone: the header's foot at 154, the bar over the keyboard at 464.
    const room = { top: 154, bottom: 464 };
    expect(caretScroll({ top: 819, bottom: 840 }, room)).toBe(840 - 464 + 5);
    expect(caretScroll({ top: 100, bottom: 121 }, room)).toBe(100 - 154 - 5);
    expect(caretScroll({ top: 300, bottom: 321 }, room)).toBe(0);
    // No room for the cursor between the two: staying above the bar wins.
    expect(caretScroll({ top: 150, bottom: 171 }, { top: 154, bottom: 160 })).toBe(171 - 160 + 5);
  });

  it("on a computer, keeps the toolbar below a header pinned over the page, and hides it while the selection is under one", async () => {
    await load();
    render(
      <>
        <header data-pinned-header />
        <Field initial="some words here" />
      </>,
    );
    const header = document.querySelector("header")!;
    header.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 100);
    const view = viewOf();
    let line = { top: 110, bottom: 130 };
    view.coordsAtPos = () => ({ left: 0, right: 10, ...line });
    select("words");
    const bar = screen.getByRole("toolbar", { name: "Formatting" });
    // No room above under the header: it goes under the selection.
    expect([bar.style.visibility, bar.style.transform]).toEqual(["visible", "translate(0px, 138px)"]);
    line = { top: 60, bottom: 80 };
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect(bar.style.visibility).toBe("hidden");
    line = { top: 300, bottom: 320 };
    act(() => void window.dispatchEvent(new Event("scroll")));
    expect([bar.style.visibility, bar.style.transform]).toEqual(["visible", "translate(0px, 292px)"]);
    const { EditorView } = await import("@codemirror/view");
    const covered = view.state.facet(EditorView.coveredMargins).map((cover) => cover(view));
    expect(covered).toEqual([expect.objectContaining({ top: 100 })]);
  });

  it("waits for a mouse to stop selecting before it shows the toolbar", async () => {
    await load();
    render(<Field initial="some words here" />);
    fireEvent.mouseDown(screen.getByRole("textbox", { name: "New capture" }), { button: 0 });
    select("words");
    expect(screen.queryByRole("toolbar")).toBeNull();
    act(() => void fireEvent.mouseUp(window));
    expect(screen.getByRole("toolbar", { name: "Formatting" })).toBeTruthy();
  });

  it("bolds, italicises and links with Ctrl+B, Ctrl+I and Ctrl+K, and the sidebar does not take Ctrl+B", async () => {
    await load();
    function SidebarState() {
      return <p>{useSidebar().open ? "sidebar open" : "sidebar shut"}</p>;
    }
    render(
      <SidebarProvider defaultOpen>
        <SidebarState />
        <Field initial="one two three" />
      </SidebarProvider>,
    );
    const field = screen.getByRole("textbox", { name: "New capture" });
    select("one");
    fireEvent.keyDown(field, { key: "b", code: "KeyB", keyCode: 66, ctrlKey: true });
    expect(changes).toHaveBeenLastCalledWith("**one** two three");
    select("two");
    fireEvent.keyDown(field, { key: "i", code: "KeyI", keyCode: 73, ctrlKey: true });
    expect(changes).toHaveBeenLastCalledWith("**one** *two* three");
    select("three");
    fireEvent.keyDown(field, { key: "k", code: "KeyK", keyCode: 75, ctrlKey: true });
    expect(changes).toHaveBeenLastCalledWith("**one** *two* [three]()");
    // Pressed again in the link, Ctrl+K takes it off and leaves the words.
    fireEvent.keyDown(field, { key: "k", code: "KeyK", keyCode: 75, ctrlKey: true });
    expect(changes).toHaveBeenLastCalledWith("**one** *two* three");
    expect(screen.getByText("sidebar open")).toBeTruthy();
    // Away from the words, Ctrl+B still folds the sidebar.
    fireEvent.keyDown(document.body, { key: "b", ctrlKey: true });
    expect(screen.getByText("sidebar shut")).toBeTruthy();
  });

  it("makes a heading, a list and a quote with Ctrl+Alt+2, Ctrl+Shift+8 and Ctrl+Shift+9, for a selection over several lines too", async () => {
    await load();
    render(<Field initial={"one\ntwo\nthree"} />);
    const field = screen.getByRole("textbox", { name: "New capture" });
    const view = viewOf();
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: 0, head: 7 } });
    });
    fireEvent.keyDown(field, { key: "*", code: "Digit8", keyCode: 56, ctrlKey: true, shiftKey: true });
    expect(changes).toHaveBeenLastCalledWith("- one\n- two\nthree");
    fireEvent.keyDown(field, { key: "(", code: "Digit9", keyCode: 57, ctrlKey: true, shiftKey: true });
    expect(changes).toHaveBeenLastCalledWith("> one\n> two\nthree");
    act(() => view.dispatch({ selection: { anchor: view.state.doc.length } }));
    fireEvent.keyDown(field, { key: "2", code: "Digit2", keyCode: 50, ctrlKey: true, altKey: true });
    expect(changes).toHaveBeenLastCalledWith("> one\n> two\n## three");
  });

  it("names each toolbar button's shortcut, in a tooltip and to assistive technology", async () => {
    await load();
    render(<Field initial="some words here" />);
    select("words");
    const bar = screen.getByRole("toolbar", { name: "Formatting" });
    expect(within(bar).getAllByRole("button").map((button) => button.getAttribute("aria-keyshortcuts"))).toEqual([
      "Control+B",
      "Control+I",
      "Control+K",
      "Control+Alt+2",
      "Control+Shift+8",
      "Control+Shift+9",
    ]);
    fireEvent.mouseEnter(within(bar).getByRole("button", { name: "Heading" }));
    fireEvent.pointerEnter(within(bar).getByRole("button", { name: "Heading" }));
    fireEvent.mouseMove(within(bar).getByRole("button", { name: "Heading" }));
    const tip = await screen.findByText("Heading", { selector: "[data-slot=tooltip-content] *, [data-slot=tooltip-content]" }, { timeout: 2000 });
    expect(tip.closest("[data-slot=tooltip-content]")?.textContent).toBe("HeadingCtrlAlt2");
  });

  it("undoes and redoes", async () => {
    await load();
    render(<Field initial="words" />);
    const field = screen.getByRole("textbox", { name: "New capture" });
    select("words");
    fireEvent.keyDown(field, { key: "b", code: "KeyB", keyCode: 66, ctrlKey: true });
    fireEvent.keyDown(field, { key: "z", code: "KeyZ", keyCode: 90, ctrlKey: true });
    expect(changes).toHaveBeenLastCalledWith("words");
    fireEvent.keyDown(field, { key: "y", code: "KeyY", keyCode: 89, ctrlKey: true });
    expect(changes).toHaveBeenLastCalledWith("**words**");
  });

  it("leaves Escape and Cmd or Ctrl+Enter to the capture, and Enter carries a list on", async () => {
    await load();
    const outside = vi.fn();
    render(
      // A page's own key handler, as the capture's dialog has.
      <div onKeyDown={(event) => outside(event.key, event.defaultPrevented)}>
        <Field initial="- one" />
      </div>,
    );
    const field = screen.getByRole("textbox", { name: "New capture" });
    const view = viewOf();
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: 5 } });
    });
    fireEvent.keyDown(field, { key: "Enter", code: "Enter", keyCode: 13 });
    expect(changes).toHaveBeenLastCalledWith("- one\n- ");
    fireEvent.keyDown(field, { key: "Escape", code: "Escape", keyCode: 27 });
    fireEvent.keyDown(field, { key: "Enter", code: "Enter", keyCode: 13, ctrlKey: true });
    expect(outside).toHaveBeenCalledWith("Escape", false);
    expect(outside).toHaveBeenCalledWith("Enter", false);
    expect(changes).toHaveBeenLastCalledWith("- one\n- ");
  });
});

describe("the slash menu", () => {
  function typeSlash(view: EditorView, text: string) {
    act(() => {
      view.focus();
      for (const char of text) view.dispatch({ ...view.state.replaceSelection(char), userEvent: "input.type" });
    });
  }

  it("lists five blocks under a slash at the start of a line, each with its Markdown, and the field points at the chosen one", async () => {
    await load();
    render(<Field />);
    typeSlash(viewOf(), "/");
    const list = screen.getByRole("listbox", { name: "Blocks" });
    const options = within(list).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Heading##", "List-", "Checklist- [ ]", "Quote>", "Code```"]);
    const field = screen.getByRole("textbox", { name: "New capture" });
    expect(field.getAttribute("aria-controls")).toBe(list.id);
    expect(field.getAttribute("aria-activedescendant")).toBe(options[0].id);
    expect(options[0].getAttribute("aria-selected")).toBe("true");
  });

  it("chooses with the arrows and picks with Enter, writing the block's Markdown", async () => {
    await load();
    render(<Field />);
    typeSlash(viewOf(), "/");
    const field = screen.getByRole("textbox", { name: "New capture" });
    fireEvent.keyDown(field, { key: "ArrowDown", code: "ArrowDown", keyCode: 40 });
    fireEvent.keyDown(field, { key: "ArrowDown", code: "ArrowDown", keyCode: 40 });
    expect(within(screen.getByRole("listbox")).getAllByRole("option")[2].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(field, { key: "Enter", code: "Enter", keyCode: 13 });
    expect(changes).toHaveBeenLastCalledWith("- [ ] ");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("narrows as the writer types, picks with a click, and closes on Escape without closing the capture", async () => {
    await load();
    const outside = vi.fn();
    render(
      <div onKeyDown={(event) => outside(event.key)}>
        <Field />
      </div>,
    );
    const view = viewOf();
    typeSlash(view, "/qu");
    expect(within(screen.getByRole("listbox")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Quote>"]);
    fireEvent.click(screen.getByRole("option", { name: /Quote/ }));
    expect(changes).toHaveBeenLastCalledWith("> ");
    typeSlash(view, "\n/");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "New capture" }), { key: "Escape", code: "Escape", keyCode: 27 });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(outside).not.toHaveBeenCalledWith("Escape");
  });

  it("is a drawer on a phone, and picking from it puts the cursor back in the words", async () => {
    stubMatchMedia(true);
    await load();
    render(<Field />);
    const view = viewOf();
    typeSlash(view, "/");
    const drawer = await screen.findByRole("dialog", { name: "Blocks" });
    expect(within(drawer).getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Heading##",
      "List-",
      "Checklist- [ ]",
      "Quote>",
      "Code```",
    ]);
    fireEvent.click(within(drawer).getByRole("button", { name: /Heading/ }));
    expect(changes).toHaveBeenLastCalledWith("## ");
    expect(view.hasFocus || document.activeElement === view.contentDOM).toBe(true);
  });
});

describe("on the essay's page", () => {
  const selects = vi.fn();
  const handle = { current: null as import("./markdown-field").MarkdownFieldHandle | null };

  /** A paragraph's field: named by its heading, with the page's marks and a layer behind the textarea. */
  function PageField({ initial = "", marks = [] }: { initial?: string; marks?: import("./live-editor").FieldMark[] }) {
    const [value, setValue] = useState(initial);
    return (
      <>
        <h3 id="point">1: The claim</h3>
        <MarkdownField
          ref={(next) => void (handle.current = next)}
          labelledBy="point"
          value={value}
          variant="page"
          marks={marks}
          backdrop={() => <span data-testid="behind">{value}</span>}
          onChange={(next, caret) => {
            changes(next, caret);
            setValue(next);
          }}
          onSelect={selects}
        />
      </>
    );
  }

  beforeEach(() => selects.mockReset());

  it("is named by the heading it sits under, with the page's layer behind the textarea until the editor loads", async () => {
    render(<PageField initial="One." />);
    expect(screen.getByRole("textbox", { name: "1: The claim" }).tagName).toBe("TEXTAREA");
    expect(screen.getByTestId("behind").closest('[aria-hidden="true"]')).toBeTruthy();
    await load();
    expect(screen.getByRole("textbox", { name: "1: The claim" }).tagName).not.toBe("TEXTAREA");
    expect(screen.queryByTestId("behind")).toBeNull();
  });

  it("tells the page where the cursor is as the writer types and moves it, as a textarea and as the editor", async () => {
    render(<PageField initial="One." />);
    const area = screen.getByRole("textbox", { name: "1: The claim" }) as HTMLTextAreaElement;
    fireEvent.focus(area);
    area.setSelectionRange(2, 2);
    fireEvent.select(area);
    expect(selects).toHaveBeenLastCalledWith(2);
    fireEvent.change(area, { target: { value: "One. T" } });
    expect(changes).toHaveBeenLastCalledWith("One. T", 6);

    await load();
    const view = viewOf("1: The claim");
    act(() => view.dispatch({ changes: { from: 6, insert: "wo." }, selection: { anchor: 9 }, userEvent: "input.type" }));
    expect(changes).toHaveBeenLastCalledWith("One. Two.", 9);
    act(() => view.dispatch({ selection: { anchor: 1 } }));
    expect(selects).toHaveBeenLastCalledWith(1);
  });

  it("draws the page's marks over the words in the editor, and follows them as they change", async () => {
    await load();
    const { rerender } = render(<PageField initial="One. Two." marks={[{ from: 5, to: 9, className: "now", attributes: { "data-sentence": "current" } }]} />);
    expect(document.querySelector('[data-sentence="current"]')?.textContent).toBe("Two.");
    rerender(<PageField initial="One. Two." marks={[{ from: 0, to: 4, className: "now", attributes: { "data-sentence": "current" } }]} />);
    expect(document.querySelector('[data-sentence="current"]')?.textContent).toBe("One.");
  });

  it("draws a heading in the words below the point's own, with room above it unless it opens the paragraph", async () => {
    await load();
    render(<PageField initial={"## Opens\nOne.\n## Later\nTwo."} />);
    const heading = (text: string) => [...document.querySelectorAll(".cm-line")].find((line) => line.textContent?.includes(text))!;
    // jsdom lays nothing out and leaves var() alone, so the rules are read as written.
    const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]) as CSSStyleRule[];
    const ruleFor = (element: Element) => rules.filter((rule) => rule.selectorText && element.matches(rule.selectorText) && rule.selectorText.includes("cm-in-page"));
    for (const text of ["Opens", "Later"]) {
      const style = ruleFor(heading(text)).find((rule) => rule.style.fontSize)!.style;
      expect([style.fontSize, style.fontWeight, style.paddingTop]).toEqual(["var(--text-xs)", "500", "calc(var(--spacing) * 3)"]);
    }
    expect(ruleFor(heading("Opens")).some((rule) => rule.style.paddingTop === "0px" || rule.style.paddingTop === "0")).toBe(true);
    expect(ruleFor(heading("Later")).some((rule) => rule.style.paddingTop === "0px" || rule.style.paddingTop === "0")).toBe(false);
  });

  it("as one of many fields, takes the editor one task at a time, the focused field first, so the page never stalls", async () => {
    vi.useFakeTimers();
    try {
      render(
        <>
          {["One", "Two", "Three"].map((name) => (
            <MarkdownField key={name} label={name} value={`${name}.`} variant="page" oneOfMany onChange={changes} />
          ))}
        </>,
      );
      const third = screen.getByRole("textbox", { name: "Three" });
      third.focus();
      await load();
      const tags = () => ["One", "Two", "Three"].map((name) => screen.getByRole("textbox", { name }).tagName === "TEXTAREA");
      expect(tags()).toEqual([true, true, false]);
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Three" }));
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(tags()).toEqual([false, true, false]);
      await act(async () => vi.runAllTimersAsync());
      expect(tags()).toEqual([false, false, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("as one of many fields held back by a press, swaps in turn once it ends, not all in one task", async () => {
    vi.useFakeTimers();
    try {
      render(
        <>
          {["One", "Two", "Three"].map((name) => (
            <MarkdownField key={name} label={name} value={`${name}.`} variant="page" oneOfMany onChange={changes} />
          ))}
        </>,
      );
      fireEvent.pointerDown(window);
      await load();
      await act(async () => vi.runAllTimersAsync());
      const tags = () => ["One", "Two", "Three"].map((name) => screen.getByRole("textbox", { name }).tagName === "TEXTAREA");
      expect(tags()).toEqual([true, true, true]);
      act(() => void fireEvent.pointerUp(window));
      expect(tags()).toEqual([true, true, true]);
      await act(async () => vi.advanceTimersByTimeAsync(0));
      expect(tags()).toEqual([false, true, true]);
      await act(async () => vi.runAllTimersAsync());
      expect(tags()).toEqual([false, false, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("as one of many fields, takes the editor only near the screen, so a long page builds what the writer can reach", async () => {
    vi.useFakeTimers();
    const watched = new Map<Element, (near: boolean) => void>();
    class FakeObserver {
      constructor(private readonly report: IntersectionObserverCallback) {}
      observe(element: Element) {
        watched.set(element, (near) => this.report([{ target: element, isIntersecting: near } as IntersectionObserverEntry], this as unknown as IntersectionObserver));
      }
      unobserve(element: Element) {
        watched.delete(element);
      }
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    try {
      render(
        <>
          {["One", "Two", "Three"].map((name) => (
            <MarkdownField key={name} label={name} value={`${name}.`} variant="page" oneOfMany onChange={changes} />
          ))}
        </>,
      );
      await load();
      const fieldOf = (name: string) => screen.getByRole("textbox", { name }).closest('[data-slot="markdown-field"]')!;
      act(() => watched.get(fieldOf("Two"))!(true));
      await act(async () => vi.runAllTimersAsync());
      const tags = () => ["One", "Two", "Three"].map((name) => screen.getByRole("textbox", { name }).tagName === "TEXTAREA");
      expect(tags()).toEqual([true, false, true]);
      act(() => watched.get(fieldOf("Three"))!(true));
      await act(async () => vi.runAllTimersAsync());
      expect(tags()).toEqual([true, false, false]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("as one of many fields, waits while the page is scrolled or typed in, then takes the editor", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      render(<MarkdownField label="One" value="One." variant="page" oneOfMany onChange={changes} />);
      await load();
      fireEvent.scroll(window);
      await act(async () => vi.advanceTimersByTimeAsync(100));
      expect(screen.getByRole("textbox", { name: "One" }).tagName).toBe("TEXTAREA");
      fireEvent.keyDown(window, { key: "a" });
      await act(async () => vi.advanceTimersByTimeAsync(200));
      expect(screen.getByRole("textbox", { name: "One" }).tagName).toBe("TEXTAREA");
      await act(async () => vi.advanceTimersByTimeAsync(400));
      expect(screen.getByRole("textbox", { name: "One" }).tagName).not.toBe("TEXTAREA");
    } finally {
      vi.useRealTimers();
    }
  });

  it("as one of many fields, tells the page of typing once the key is painted, the keys of a frame at once, and at once on leaving", async () => {
    await load();
    render(<MarkdownField label="One" value="One." variant="page" oneOfMany onChange={changes} />);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "One" }).tagName).not.toBe("TEXTAREA"));
    const view = viewOf("One");
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: 4 } });
      for (const char of " Two") view.dispatch({ ...view.state.replaceSelection(char), userEvent: "input.type" });
    });
    expect(changes).not.toHaveBeenCalled();
    await waitFor(() => expect(changes).toHaveBeenCalledTimes(1));
    expect(changes).toHaveBeenLastCalledWith("One. Two", 8);

    act(() => view.dispatch({ ...view.state.replaceSelection("."), userEvent: "input.type" }));
    fireEvent.blur(view.contentDOM);
    expect(changes).toHaveBeenLastCalledWith("One. Two.", 9);
  });

  it("as one of many fields, keeps keys typed after those the page heard, when the page draws the older words late", async () => {
    await load();
    function LatePage() {
      const [value, setValue] = useState("One.");
      return (
        <>
          {["One. ", "One. Two."].map((words, i) => (
            <Button key={words} type="button" onClick={() => setValue(words)}>
              {`draw ${i}`}
            </Button>
          ))}
          <MarkdownField label="One" value={value} variant="page" oneOfMany onChange={changes} />
        </>
      );
    }
    const draw = (words: string) => fireEvent.click(screen.getByRole("button", { name: `draw ${["One. ", "One. Two."].indexOf(words)}` }));
    render(<LatePage />);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "One" }).tagName).not.toBe("TEXTAREA"));
    const view = viewOf("One");
    const key = (char: string) => act(() => view.dispatch({ ...view.state.replaceSelection(char), userEvent: "input.type" }));
    act(() => {
      view.focus();
      view.dispatch({ selection: { anchor: 4 } });
    });
    key(" ");
    await waitFor(() => expect(changes).toHaveBeenLastCalledWith("One. ", 5));
    key("T");
    // The page draws what it heard after the writer has typed on.
    act(() => draw("One. "));
    expect(view.state.doc.toString()).toBe("One. T");
    // Words the page puts in itself still reach the editor.
    act(() => draw("One. Two."));
    expect(view.state.doc.toString()).toBe("One. Two.");
  });

  it("puts the cursor where the page asks, as a textarea and as the editor", async () => {
    const { unmount } = render(<PageField initial="One. Two." />);
    act(() => handle.current!.focusAt(4));
    const area = screen.getByRole("textbox", { name: "1: The claim" }) as HTMLTextAreaElement;
    expect([document.activeElement, area.selectionStart]).toEqual([area, 4]);
    unmount();

    await load();
    render(<PageField initial="One. Two." />);
    act(() => handle.current!.focusAt(4));
    const view = viewOf("1: The claim");
    expect([view.hasFocus, view.state.selection.main.head]).toEqual([true, 4]);
  });
});
