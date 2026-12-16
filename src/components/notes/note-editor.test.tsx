import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import type { SaveState } from "@/lib/notes/actions";
import { pick } from "@/test/pick";

import { NoteEditor } from "./note-editor";

afterEach(cleanup);

const note = {
  title: "A note is a letter to a later self",
  kind: "quote" as const,
  source: "A talk",
  body: "# Heading\n\n- point",
  inInbox: false,
};

function lastForm(action: ReturnType<typeof vi.fn>) {
  return action.mock.calls.at(-1)?.[1] as FormData;
}

describe("NoteEditor", () => {
  it("shows the note's title, kind, source and Markdown body", () => {
    render(<NoteEditor note={note} action={vi.fn()} />);

    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(note.title);
    expect(screen.getByRole("combobox", { name: "Kind" }).textContent).toContain("Quote");
    expect((screen.getByLabelText("Source") as HTMLInputElement).value).toBe("A talk");
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe(note.body);
    expect(screen.queryByRole("button", { name: "Move to Notecards" })).toBeNull();
  });

  it("saves every field and says so", async () => {
    const action = vi.fn<(state: SaveState, formData: FormData) => Promise<SaveState>>();
    action.mockResolvedValue({ saved: "saved" });
    render(<NoteEditor note={note} action={action} />);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New title" } });
    await pick("Kind", "Idea");
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "**bold**" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved"));
    const formData = lastForm(action);
    expect(Object.fromEntries(formData)).toMatchObject({
      title: "New title",
      kind: "idea",
      source: "A talk",
      body: "**bold**",
      in_inbox: "false",
    });
  });

  it("offers to move an inbox note to Notecards", async () => {
    const action = vi.fn<(state: SaveState, formData: FormData) => Promise<SaveState>>();
    action.mockResolvedValue({ saved: "filed" });
    render(<NoteEditor note={{ ...note, kind: null, inInbox: true }} action={action} />);

    expect(screen.getByRole("combobox", { name: "Kind" }).textContent).toContain("Not filed yet");
    fireEvent.click(screen.getByRole("button", { name: "Move to Notecards" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Moved to Notecards"));
    expect(lastForm(action).get("intent")).toBe("file");
    expect(lastForm(action).get("in_inbox")).toBe("true");
  });

  it("starts empty for a new note and shows what went wrong", async () => {
    const action = vi.fn<(state: SaveState, formData: FormData) => Promise<SaveState>>();
    action.mockResolvedValue({ error: "Pick a kind." });
    render(<NoteEditor action={action} footer={<Button type="button">Extra</Button>} />);

    expect(screen.getByRole("combobox", { name: "Kind" }).textContent).toContain("Pick a kind");
    expect(screen.getByRole("button", { name: "Extra" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Untitled thought" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Pick a kind.");
  });

  it("keeps what the writer typed when a save fails", async () => {
    const action = vi.fn<(state: SaveState, formData: FormData) => Promise<SaveState>>();
    action.mockResolvedValue({ error: "That didn't save. Try again." });
    render(<NoteEditor note={note} action={action} />);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Changed title" } });
    fireEvent.change(screen.getByLabelText("Source"), { target: { value: "A book" } });
    fireEvent.change(screen.getByLabelText("Body"), { target: { value: "Changed body" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await screen.findByRole("alert");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Changed title");
    expect((screen.getByLabelText("Source") as HTMLInputElement).value).toBe("A book");
    expect((screen.getByLabelText("Body") as HTMLTextAreaElement).value).toBe("Changed body");
  });
});
