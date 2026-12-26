import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Paragraph, paragraphText } from "@/lib/pieces/sentences";
import { clearScopes, openScope } from "@/lib/kept-store";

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

function sentence(id: string, bodies: string[], gap = " ", chosen = 0) {
  const tries = bodies.map((body, i) => ({ id: `${id}-t${i}`, body }));
  return { id, tries, chosen: tries[chosen].id, gap };
}

const written: Paragraph = {
  placed: [sentence("s1", ["One."]), sentence("s2", ["Two.", "Deux."]), sentence("s3", ["Three."], "")],
  taken: [sentence("s4", ["Four.", "Quatre."])],
};

function setup(initial: Paragraph = written, current = true) {
  const onFocus = vi.fn();
  const view = render(
    <>
      <h3 id="heading">1: The claim</h3>
      <ParagraphEditor
        pieceId="p1"
        place={place}
        initial={initial}
        labelledBy="heading"
        current={current}
        onFocus={onFocus}
      />
    </>,
  );
  return {
    onFocus,
    unmount: view.unmount,
    field: screen.getByRole("textbox", { name: "1: The claim" }) as HTMLTextAreaElement,
  };
}

/** Puts the cursor at this place, as a click would. */
function cursorAt(field: HTMLTextAreaElement, at: number) {
  fireEvent.focus(field);
  field.setSelectionRange(at, at);
  fireEvent.select(field);
}

function lastSaved(): Paragraph {
  return saveParagraph.mock.calls[saveParagraph.mock.calls.length - 1][2];
}

beforeEach(() => {
  saveParagraph.mockReset().mockResolvedValue({});
  clearScopes();
  openScope("u1:w1");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ParagraphEditor", () => {
  it("shows the chosen try of each sentence as the paragraph, and marks the sentence the cursor is in", () => {
    const { field, onFocus } = setup();
    expect(field.value).toBe("One. Two. Three.");
    cursorAt(field, 6);
    expect(onFocus).toHaveBeenCalled();
    expect(document.querySelector('[data-sentence="current"]')?.textContent).toBe("Two.");
  });

  it("draws the marks behind the page with see-through words, so the text is never painted twice", () => {
    const { field } = setup();
    cursorAt(field, 6);
    const mark = document.querySelector('[data-sentence="current"]');
    const backdrop = mark?.closest('[aria-hidden="true"]');
    expect(backdrop?.contains(field)).toBe(false);
    expect(mark?.closest(".text-transparent")).toBeTruthy();
  });

  it("keeps the words when a save fails, and tries again on its own", async () => {
    vi.useFakeTimers();
    try {
      saveParagraph.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      const { field } = setup({ placed: [], taken: [] });
      fireEvent.change(field, { target: { value: "Kept." } });
      fireEvent.blur(field);
      await act(async () => {});
      expect(field.value).toBe("Kept.");

      await act(async () => vi.advanceTimersByTimeAsync(2000));
      expect(saveParagraph).toHaveBeenCalledTimes(2);
      expect(lastSaved().placed.map((one) => one.tries[0].body)).toEqual(["Kept."]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves the last words when the writer leaves the page by a link before the pause is over", async () => {
    const { field, unmount } = setup({ placed: [], taken: [] });
    fireEvent.change(field, { target: { value: "Last words." } });
    unmount();
    await act(async () => {});
    expect(saveParagraph).toHaveBeenCalledTimes(1);
    expect(lastSaved().placed.map((one) => one.tries[0].body)).toEqual(["Last words."]);
  });

  it("opens the tries under the sentence with Ctrl+Enter, and chooses one for the piece", async () => {
    const { field } = setup();
    cursorAt(field, 6);
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });

    const box = screen.getByRole("region", { name: "Tries at this sentence" });
    expect(screen.queryByRole("textbox", { name: "1: The claim" })).toBeNull();
    expect(document.querySelector("mark")?.textContent).toBe("Two.");
    fireEvent.click(within(box).getByRole("radio", { name: "Try 2: Deux." }));
    expect(document.querySelector("mark")?.textContent).toBe("Deux.");
    await waitFor(() => expect(lastSaved().placed[1].chosen).toBe("s2-t1"));

    fireEvent.click(within(box).getByRole("button", { name: "Done" }));
    const back = screen.getByRole("textbox", { name: "1: The claim" }) as HTMLTextAreaElement;
    expect(back.value).toBe("One. Deux. Three.");
    expect(back.selectionStart).toBe("One. Deux.".length);
  });

  it("leaves a paragraph stored with the old sentence cut as it is on opening, and cuts it anew for its tries", async () => {
    vi.useFakeTimers();
    const stored: Paragraph = {
      placed: [sentence("s1", ["This is **important."], ""), sentence("s2", ["** And this follows on."], "")],
      taken: [],
    };
    const { field } = setup(stored);
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(saveParagraph).not.toHaveBeenCalled();
    vi.useRealTimers();

    cursorAt(field, 0);
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    expect(document.querySelector("mark")?.textContent).toBe("This is **important.**");
    const another = screen.getByRole("textbox", { name: "Write another try" });
    fireEvent.change(another, { target: { value: "This is **vital.**" } });
    fireEvent.keyDown(another, { key: "Enter" });
    fireEvent.click(screen.getByRole("radio", { name: "Try 2: This is **vital.**" }));
    await waitFor(() => expect(paragraphText(lastSaved().placed)).toBe("This is **vital.** And this follows on."));
  });

  it("cuts a paragraph stored with the old sentence cut anew when the writer types in it", async () => {
    const stored: Paragraph = {
      placed: [sentence("s1", ["It *ends.", "It *stops."], ""), sentence("s2", ["* Then more."], "")],
      taken: [],
    };
    const { field } = setup(stored);
    cursorAt(field, field.value.length);
    fireEvent.change(field, { target: { value: "It *ends.* Then more!" } });
    fireEvent.blur(field);
    await waitFor(() => expect(lastSaved().placed.map((one) => one.tries[0].body)).toEqual(["It *ends.*", "Then more!"]));
    expect(lastSaved().placed[0].id).toBe("s1");
    expect(lastSaved().placed[0].tries[1].body).toBe("It *stops.");
  });

  it("keeps a paragraph break after the sentence while its tries are open", () => {
    const { field } = setup({ placed: [sentence("s1", ["One."], "\n\n"), sentence("s2", ["Two."], "")], taken: [] });
    cursorAt(field, 0);
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    expect(screen.getByText(/Two\./).textContent).toBe("\n\nTwo.");
  });

  it("adds a try the writer wrote, and closes from the words around the box", async () => {
    const { field } = setup();
    cursorAt(field, 0);
    fireEvent.click(screen.getByRole("button", { name: /Another try/ }));
    const another = screen.getByRole("textbox", { name: "Write another try" });
    fireEvent.change(another, { target: { value: "Uno." } });
    fireEvent.keyDown(another, { key: "Enter" });
    await waitFor(() => expect(lastSaved().placed[0].tries.map((one) => one.body)).toEqual(["One.", "Uno."]));

    fireEvent.click(screen.getByText("Two. Three."));
    expect(screen.queryByRole("region", { name: "Tries at this sentence" })).toBeNull();
  });

  it("joins a sentence with the one before or after, and splits one where the cursor is", async () => {
    const { field } = setup({ placed: [sentence("s1", ["Mr."]), sentence("s2", ["Smith came home."], "")], taken: [] });
    // The ways to move a sentence's edge are in the paragraph's menu.
    const more = async (name: string) => {
      fireEvent.click(screen.getByRole("button", { name: "More for this paragraph" }));
      return screen.findByRole("menuitem", { name });
    };

    cursorAt(field, 6);
    fireEvent.click(await more("Join with the sentence before"));
    await waitFor(() => expect(lastSaved().placed.map((one) => one.tries[0].body)).toEqual(["Mr. Smith came home."]));

    cursorAt(field, "Mr. Smith ".length);
    fireEvent.click(await more("Split at the cursor"));
    await waitFor(() =>
      expect(lastSaved().placed.map((one) => one.tries.find((t) => t.id === one.chosen)?.body)).toEqual([
        "Mr. Smith",
        "came home.",
      ]),
    );
    cursorAt(field, 0);
    fireEvent.click(await more("Join with the sentence after"));
    await waitFor(() => expect(lastSaved().placed).toHaveLength(1));
  });

  it("shows sentences taken out of the text, and puts one back with its tries", async () => {
    const { field } = setup();
    cursorAt(field, 0);
    fireEvent.click(screen.getByRole("button", { name: "1 taken out" }));
    const taken = screen.getByRole("list", { name: "Taken out" });
    expect(taken.textContent).toContain("Four.");
    expect(taken.textContent).toContain("2 tries");
    cursorAt(field, 0);
    fireEvent.click(within(taken).getByRole("button", { name: "Put back" }));
    expect(field.value).toBe("One. Four. Two. Three.");
    expect(screen.queryByRole("list", { name: "Taken out" })).toBeNull();
    await waitFor(() => expect(lastSaved().taken).toEqual([]));
  });

  it("shows the sentence tools only on the point being written", () => {
    setup(written, false);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});
