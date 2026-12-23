import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openScope } from "@/lib/kept-store";
import { pick } from "@/test/pick";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh }) }));
vi.mock("@/lib/notes/actions", () => ({ deleteNote: vi.fn(), restoreNote: vi.fn(), dropNoteImages: vi.fn() }));

const { NoteEditor } = await import("./note-editor");
const { NoteShell } = await import("./note-shell");

const note = {
  id: "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f",
  title: "A note is a letter to a later self",
  kind: "quote" as const,
  source: "A talk",
  body: "# Heading\n\n- point",
  createdAt: "2026-12-16T09:00:00Z",
  sourcePath: null,
};
const key = `hone:note:u1:w1:${note.id}`;
const fetchMock = vi.fn();

function renderEditor(shown = note) {
  return render(
    <NoteShell noteId={shown.id}>
      <NoteEditor note={shown} />
    </NoteShell>,
  );
}

const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string).fields);

beforeEach(() => {
  localStorage.clear();
  openScope("u1:w1");
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(Response.json({}));
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("NoteEditor", () => {
  it("shows the title, one line of kind, source and date, then the words, with no Save button", () => {
    renderEditor();
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(note.title);
    const about = screen.getByRole("group", { name: "About this note" });
    expect(about.textContent).toContain("Quote");
    expect(about.textContent).toContain("16 December 2026");
    expect((screen.getByLabelText("Source") as HTMLInputElement).value).toBe("A talk");
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe(note.body);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByText("Body")).toBeNull();
  });

  it("keeps every change in the browser at once and sends it a moment after the last key", async () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "New words" } });
    expect(JSON.parse(localStorage.getItem(key)!).body).toBe("New words");
    expect(fetchMock).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(sent()).toEqual([{ title: note.title, kind: "quote", source: "A talk", sourcePage: "", body: "New words", setHere: [] }]);
  });

  it("refreshes the pages kept for Back once the writer leaves and the saves have landed", async () => {
    const { unmount } = renderEditor();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "A newer title" } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(refresh).not.toHaveBeenCalled();

    unmount();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sends a kind change at once", async () => {
    vi.useRealTimers();
    renderEditor();
    await pick("Kind", "Idea");
    expect(sent().at(-1)).toMatchObject({ kind: "idea" });
  });

  it("sends a change still waiting when the page is left", async () => {
    const { unmount } = renderEditor();
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Leaving now" } });
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(sent()).toEqual([expect.objectContaining({ body: "Leaving now" })]);
  });

  it("puts back words this browser kept and sends them", async () => {
    localStorage.setItem(key, JSON.stringify({ ...note, body: "Kept while offline", id: undefined, createdAt: undefined }));
    renderEditor();
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe("Kept while offline");
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(sent()).toEqual([expect.objectContaining({ body: "Kept while offline" })]);
  });

  it("puts back words refused as too long, says why, and sends them again only once the writer edits", async () => {
    const tooLong = "Too long to keep as one note. Split it.";
    localStorage.setItem(key, JSON.stringify({ title: note.title, kind: note.kind, source: note.source, body: "Very long" }));
    localStorage.setItem(`hone:refused:note:u1:w1:${note.id}`, tooLong);
    renderEditor();
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe("Very long");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(tooLong);

    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Shorter" } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(sent()).toEqual([expect.objectContaining({ body: "Shorter" })]);
    expect(localStorage.getItem(`hone:refused:note:u1:w1:${note.id}`)).toBeNull();
  });

  it("keeps a gone note's words on its page to copy out, and lets them go when the writer leaves", async () => {
    fetchMock.mockResolvedValue(Response.json({ error: "This note is gone, so these words were not kept.", refused: true }));
    const { unmount } = renderEditor();
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Typed as it went" } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByRole("status").textContent).toBe("This note is gone, so these words were not kept.");
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe("Typed as it went");
    expect(localStorage.getItem(key)).not.toBeNull();

    unmount();
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(`hone:refused:note:u1:w1:${note.id}`)).toBeNull();
  });

  it("keeps the title to one line that wraps: Enter goes on to the words", () => {
    renderEditor();
    const title = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Title" });
    fireEvent.change(title, { target: { value: "Two\nlines" } });
    expect(title.value).toBe("Two lines");
    fireEvent.keyDown(title, { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Body" }));
  });

  it("keeps the … in reach beside a long unbroken title", () => {
    renderEditor({ ...note, title: "x".repeat(300) });
    const title = screen.getByRole("textbox", { name: "Title" });
    const actions = screen.getByRole("button", { name: "Note actions" });
    // A textarea wraps even an unbroken word, and the … never gives up its room to it.
    expect(title.tagName).toBe("TEXTAREA");
    expect(actions.parentElement).toBe(title.parentElement);
    expect(actions.className).toContain("shrink-0");
  });

  it("asks for a title only once the writer has left it empty", () => {
    renderEditor();
    const title = screen.getByLabelText("Title");
    fireEvent.change(title, { target: { value: "" } });
    expect(screen.queryByText("Needs a title")).toBeNull();
    fireEvent.blur(title);
    expect(screen.getByText("Needs a title")).toBeTruthy();
    fireEvent.change(title, { target: { value: "Back" } });
    expect(screen.queryByText("Needs a title")).toBeNull();
  });

  it("says nothing about saving unless a save is failing", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    // A note of its own, so no save left over from another test is counted.
    renderEditor({ ...note, id: "5a1d2e3f-4b5c-4d6e-8f70-8192a3b4c5d6" });
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "No signal" } });
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(screen.getByRole("status").textContent).toBe("Not saved yet. Retrying.");
  });
});
