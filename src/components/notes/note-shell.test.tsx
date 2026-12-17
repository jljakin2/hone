import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import { openScope } from "@/lib/kept-store";

const replace = vi.fn();
const deleteNote = vi.fn();
const restoreNote = vi.fn();
const dropNoteImages = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/notes/actions", () => ({ deleteNote, restoreNote, dropNoteImages }));

const { NoteShell, undoFor, useDeleteNote } = await import("./note-shell");
const { noteStore } = await import("./note-store");

const id = "6b2c3d4e-5f60-4718-9a2b-3c4d5e6f7a8b";
const unsaved = { title: "Kept", kind: "idea" as const, source: "", body: "Words the server never got" };
const fetchMock = vi.fn();

function DeleteButton() {
  const remove = useDeleteNote();
  return <Button onClick={remove}>Delete</Button>;
}

function renderShell() {
  render(
    <NoteShell noteId={id}>
      <p>The note</p>
      <DeleteButton />
    </NoteShell>,
  );
}

beforeEach(() => {
  localStorage.clear();
  openScope("u1:w1");
  vi.useFakeTimers();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetchMock);
  deleteNote.mockResolvedValue({ deleted: { snapshot: { note: { id } }, images: ["w1/n/a.png"] } });
  restoreNote.mockResolvedValue({});
  replace.mockReset();
  dropNoteImages.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("deleting a note", () => {
  it("an undo puts the note back and sends again the words a failing save never got there", async () => {
    noteStore.keep(id, unsaved);
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("The note").closest("[hidden]")).not.toBeNull();
    expect(noteStore.kept()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(restoreNote).toHaveBeenCalledWith({ note: { id } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).fields).toEqual(unsaved);
    expect(screen.getByText("The note").closest("[hidden]")).toBeNull();
  });

  it("left alone, the delete stands: the images go and the page moves to Notecards", async () => {
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(undoFor));
    expect(dropNoteImages).toHaveBeenCalledWith(id, ["w1/n/a.png"]);
    expect(replace).toHaveBeenCalledWith("/notecards");
  });

  it("hides the note and offers Undo before the server answers, and an undo shows it again before the server answers", async () => {
    deleteNote.mockReturnValue(new Promise(() => {}));
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    expect(screen.getByText("The note").closest("[hidden]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();

    deleteNote.mockResolvedValue({ deleted: { snapshot: { note: { id } }, images: [] } });
    restoreNote.mockReturnValue(new Promise(() => {}));
    cleanup();
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByText("The note").closest("[hidden]")).toBeNull();
  });

  it("a delete that fails brings the note back and says so", async () => {
    deleteNote.mockResolvedValue({ error: "nope" });
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole("alert").textContent).toBe("That didn't delete. Try again.");
    expect(screen.getByText("The note").closest("[hidden]")).toBeNull();
  });
});
