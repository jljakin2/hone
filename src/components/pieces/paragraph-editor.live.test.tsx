import type { EditorView } from "@codemirror/view";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "@/test/match-media";
import type { Paragraph } from "@/lib/pieces/sentences";
import { clearScopes, openScope } from "@/lib/kept-store";

// The paragraph with the real editor in it, loaded when a test lets it, so the
// swap from the textarea can be watched. Other tests of the page keep the textarea.
const gate = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let loaded: typeof import("@/components/editor/live-editor") | null = null;
  let release = () => {};
  let ready = new Promise<void>((resolve) => (release = resolve));
  return {
    listeners,
    loaded: () => loaded,
    async load() {
      await ready;
      loaded ??= await import("@/components/editor/live-editor");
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
vi.mock("@/components/editor/load", () => ({
  loadEditor: gate.load,
  loadedEditor: gate.loaded,
  onEditorLoaded(listener: () => void) {
    gate.listeners.add(listener);
    return () => gate.listeners.delete(listener);
  },
  warmEditor: () => () => {},
}));

const saveParagraph = vi.fn();
// The editor saves through its kept store; the tests read each save as the piece, the place and the paragraph.
vi.mock("@/lib/pieces/kept-actions", () => ({
  keepClaim: vi.fn(),
  keepIdeas: vi.fn(),
  keepBrainDump: vi.fn(),
  keepParagraph: (_writer: string, _under: string, kept: { pieceId: string; place: unknown; paragraph: unknown }) =>
    saveParagraph(kept.pieceId, kept.place, kept.paragraph),
}));

const { ParagraphEditor } = await import("./paragraph-editor");

const place = { id: "g1", ideaId: "i1", noteId: null };

function sentence(id: string, bodies: string[], gap = " ") {
  const tries = bodies.map((body, i) => ({ id: `${id}-t${i}`, body }));
  return { id, tries, chosen: tries[0].id, gap };
}

const written: Paragraph = {
  placed: [sentence("s1", ["One."]), sentence("s2", ["Two.", "Deux."]), sentence("s3", ["Three."], "")],
  taken: [],
};

function setup(initial: Paragraph = written) {
  return render(
    <>
      <h3 id="heading">1: The claim</h3>
      <ParagraphEditor pieceId="p1" place={place} initial={initial} labelledBy="heading" current onFocus={() => {}} />
    </>,
  );
}

async function load() {
  await act(async () => {
    gate.release();
    await gate.load();
  });
}

/** A paragraph takes the editor in its turn, a task after it is drawn. */
async function editorReady() {
  await waitFor(() => expect(field().tagName).not.toBe("TEXTAREA"));
}

let viewFrom: (element: HTMLElement) => EditorView;
const field = () => screen.getByRole("textbox", { name: "1: The claim" });
const view = () => viewFrom(field());

/** Typed by the writer at the cursor, a key at a time. */
function type(text: string) {
  const live = view();
  act(() => {
    for (const char of text) live.dispatch({ ...live.state.replaceSelection(char), userEvent: "input.type" });
  });
}

function lastSaved(): Paragraph {
  return saveParagraph.mock.calls[saveParagraph.mock.calls.length - 1][2];
}

beforeAll(async () => {
  const { EditorView } = await import("@codemirror/view");
  viewFrom = (element) => EditorView.findFromDOM(element)!;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

beforeEach(() => {
  gate.reset();
  stubMatchMedia(false);
  saveParagraph.mockReset().mockResolvedValue({});
  clearScopes();
  openScope("u1:w1");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a paragraph with formatting", () => {
  it("loses no key when the paragraph swaps from textarea to editor, and saves the plain Markdown typed", async () => {
    setup({ placed: [], taken: [] });
    const area = field() as HTMLTextAreaElement;
    area.focus();
    fireEvent.change(area, { target: { value: "Keep it " } });
    await load();
    expect(field().tagName).not.toBe("TEXTAREA");
    expect(document.activeElement).toBe(field());
    act(() => view().dispatch({ selection: { anchor: view().state.doc.length } }));
    type("**short.** Then go.");
    fireEvent.blur(field());
    await waitFor(() => expect(lastSaved().placed.map((one) => one.tries[0].body)).toEqual(["Keep it **short.**", "Then go."]));
    expect(view().state.doc.toString()).toBe("Keep it **short.** Then go.");
  });

  it("renders Markdown as it is typed, as a note's body does", async () => {
    await load();
    setup({ placed: [], taken: [] });
    await editorReady();
    act(() => view().focus());
    type("A **bold** word.\n- A list. ");
    expect(field().querySelector(".cm-strong")?.textContent).toContain("bold");
    expect(field().querySelector(".cm-list-line")).toBeTruthy();
  });

  it("marks the sentence the cursor is in, and the one with more than one try, over the rendered words", async () => {
    await load();
    setup();
    await editorReady();
    act(() => {
      view().focus();
      view().dispatch({ selection: { anchor: 6 } });
    });
    await waitFor(() => expect(field().querySelector('[data-sentence="current"]')?.textContent).toBe("Two."));
    expect(field().querySelector(".decoration-dotted")?.textContent).toBe("Two.");
    act(() => view().dispatch({ selection: { anchor: 0 } }));
    await waitFor(() => expect(field().querySelector('[data-sentence="current"]')?.textContent).toBe("One."));
  });

  it("costs one editor update a key, and none in the other paragraphs, however many the page holds", async () => {
    const { EditorView } = await import("@codemirror/view");
    await load();
    render(
      <>
        {["a", "b", "c"].map((name) => (
          <div key={name}>
            <h3 id={`heading-${name}`}>Point {name}</h3>
            <ParagraphEditor
              pieceId="p1"
              place={{ ...place, id: name }}
              initial={written}
              labelledBy={`heading-${name}`}
              current={name === "b"}
              onFocus={() => {}}
            />
          </div>
        ))}
      </>,
    );
    const tags = () => ["a", "b", "c"].map((name) => screen.getByRole("textbox", { name: `Point ${name}` }).tagName);
    await waitFor(() => expect(tags()).not.toContain("TEXTAREA"));
    const live = screen.getByRole("textbox", { name: "Point b" });
    const typed = viewFrom(live);
    act(() => {
      typed.focus();
      typed.dispatch({ selection: { anchor: 6 } });
    });
    await waitFor(() => expect(live.querySelector('[data-sentence="current"]')?.textContent).toBe("Two."));
    const updates = vi.spyOn(EditorView.prototype, "update");
    try {
      act(() => {
        for (const char of "abc") typed.dispatch({ ...typed.state.replaceSelection(char), userEvent: "input.type" });
      });
      // The page hears of the keys once they are painted, and moves its mark with them.
      await waitFor(() => expect(live.querySelector('[data-sentence="current"]')?.textContent).toBe("Tabcwo."));
      const whose = updates.mock.contexts.map((view) => (view === typed ? "typed" : "other"));
      expect(whose).toEqual(["typed", "typed", "typed"]);
      expect(typed.state.doc.toString()).toBe("One. Tabcwo. Three.");
    } finally {
      updates.mockRestore();
    }
  });

  it("opens the tries with Ctrl+Enter from the editor and puts the cursor back after the sentence", async () => {
    await load();
    setup();
    await editorReady();
    act(() => {
      view().focus();
      view().dispatch({ selection: { anchor: 6 } });
    });
    await waitFor(() => expect(field().querySelector('[data-sentence="current"]')?.textContent).toBe("Two."));
    // Typed in the same frame as the shortcut: the tries open on the words as they are now.
    type("x");
    fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true });
    expect(document.querySelector("mark")?.textContent).toBe("Txwo.");
    const box = screen.getByRole("region", { name: "Tries at this sentence" });
    fireEvent.click(within(box).getByRole("radio", { name: "Try 2: Deux." }));
    fireEvent.click(within(box).getByRole("button", { name: "Done" }));
    expect(view().state.doc.toString()).toBe("One. Deux. Three.");
    expect([view().hasFocus, view().state.selection.main.head]).toEqual([true, "One. Deux.".length]);
    await waitFor(() => expect(lastSaved().placed[1].chosen).toBe("s2-t1"));
  });

  it("keeps the paragraph formatted while its tries are open, the tried sentence alone showing its marks", async () => {
    await load();
    setup({
      placed: [
        sentence("s1", ["## Start\n"], ""),
        sentence("s2", ["One **bold**."]),
        sentence("s3", ["Two *it*."]),
        sentence("s4", ["See [the source](https://example.com) and `code`."], ""),
      ],
      taken: [],
    });
    await editorReady();
    const at = "## Start\nOne **bold**. T".length;
    act(() => {
      view().focus();
      view().dispatch({ selection: { anchor: at } });
    });
    await waitFor(() => expect(field().querySelector('[data-sentence="current"]')?.textContent).toMatch(/^Two/));
    fireEvent.keyDown(field(), { key: "Enter", ctrlKey: true });
    screen.getByRole("region", { name: "Tries at this sentence" });

    expect(document.querySelector("mark")?.textContent).toBe("Two *it*.");
    const words = document.querySelector("mark")!.parentElement!.parentElement!;
    const shown = [...words.querySelectorAll(":scope > span.cursor-text")].map((span) => span.textContent).join("|");
    expect(shown).toBe("Start\nOne bold. Two *it*.|See the source and code.");
    expect(within(words).getByText("bold").className).toContain("font-semibold");
    expect(within(words).getByText("Start").className).toContain("text-xs");
    expect(within(words).getByText("code").className).toContain("font-mono");
  });

  it("offers the formatting toolbar for a selection and the block list after a slash, as in a note", async () => {
    await load();
    setup();
    await editorReady();
    act(() => {
      view().focus();
      view().dispatch({ selection: { anchor: 0, head: 4 } });
    });
    const bar = screen.getByRole("toolbar", { name: "Formatting" });
    fireEvent.click(within(bar).getByRole("button", { name: "Bold" }));
    expect(view().state.doc.toString()).toBe("**One.** Two. Three.");

    act(() => view().dispatch({ selection: { anchor: view().state.doc.length } }));
    type("\n/");
    expect(within(screen.getByRole("listbox", { name: "Blocks" })).getAllByRole("option")).toHaveLength(5);
    fireEvent.keyDown(field(), { key: "Escape" });
    fireEvent.blur(field());
    await waitFor(() => expect(lastSaved().placed.map((one) => one.tries[0].body)).toContain("**One.**"));
  });
});
