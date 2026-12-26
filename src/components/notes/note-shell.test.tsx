import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import { openScope } from "@/lib/kept-store";

const replace = vi.fn();
const push = vi.fn();
const deleteNote = vi.fn();
const restoreNote = vi.fn();
const dropNoteImages = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push }) }));
vi.mock("@/lib/notes/actions", () => ({ deleteNote, restoreNote, dropNoteImages }));

const { NoteShell, undoFor, useDeleteNote } = await import("./note-shell");
const { NoteToasts } = await import("./note-delete");
const { noteStore } = await import("./note-store");

const id = "6b2c3d4e-5f60-4718-9a2b-3c4d5e6f7a8b";
const unsaved = { title: "Kept", kind: "idea" as const, source: "", body: "Words the server never got" };
const fetchMock = vi.fn();

function DeleteButton() {
  const remove = useDeleteNote();
  return <Button onClick={() => remove("primitive")}>Delete</Button>;
}

function renderShell() {
  render(
    <>
      <NoteShell noteId={id}>
        <p>The note</p>
        <DeleteButton />
      </NoteShell>
      <NoteToasts />
    </>,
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
  push.mockReset();
  dropNoteImages.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("deleting a note", () => {
  it("goes back to the list with the undo on offer, and an undo puts the note back, sends again the words a failing save never got there, and opens it", async () => {
    noteStore.keep(id, unsaved);
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    expect(screen.getByText("The note").closest("[hidden]")).not.toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(replace).toHaveBeenCalledWith("/notecards");
    expect(noteStore.kept()).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(restoreNote).toHaveBeenCalledWith({ note: { id } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).fields).toEqual(unsaved);
    expect(push).toHaveBeenCalledWith(`/notes/${id}`);
    expect(dropNoteImages).not.toHaveBeenCalled();
  });

  it("left alone, the delete stands and the images go", async () => {
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(undoFor + 1000));
    expect(dropNoteImages).toHaveBeenCalledWith(id, ["w1/n/a.png"]);
    expect(restoreNote).not.toHaveBeenCalled();
  });

  it("an undo the server refuses says so and is offered again, with the words still to send", async () => {
    noteStore.keep(id, unsaved);
    restoreNote.mockResolvedValueOnce({ error: "That didn't come back. Try again." });
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("That didn't come back. Try again.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).fields).toMatchObject(unsaved);
    expect(push).toHaveBeenCalledWith(`/notes/${id}`);
  });

  it("a delete that fails brings the note back and says so", async () => {
    deleteNote.mockResolvedValue({ error: "nope" });
    renderShell();
    fireEvent.click(screen.getByText("Delete"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByRole("alert").textContent).toBe("That didn't delete. Try again.");
    expect(screen.getByText("The note").closest("[hidden]")).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });
});
