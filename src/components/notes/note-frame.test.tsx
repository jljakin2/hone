import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openScope } from "@/lib/kept-store";

const id = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
// The note being opened, before the address bar moves to it.
vi.mock("next/navigation", () => ({ useParams: () => ({ id }) }));
window.history.replaceState(null, "", "/notes/0a0a0a0a-0000-4000-8000-000000000000");

const { NoteFrame } = await import("./note-frame");

beforeEach(() => {
  localStorage.clear();
  openScope("u1:w1");
});

afterEach(cleanup);

describe("the note page before its note arrives", () => {
  it("holds the title's place and the …'s, still and with nothing to press, when this browser keeps nothing", () => {
    const { container } = render(<NoteFrame />);
    const title = container.querySelector("[data-note-frame-title]");
    expect(title).not.toBeNull();
    expect(container.querySelector(".animate-pulse")).toBeNull();
    // The "…" has its place, but nothing to press until the note is there.
    expect(container.querySelector("[data-note-frame-actions]")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("shows the copy this browser kept of the note at once", () => {
    localStorage.setItem(
      `hone:note:u1:w1:${id}`,
      JSON.stringify({ title: "Paper first", kind: "quote", source: "A talk", body: "Kept words\n\non two lines" }),
    );
    render(<NoteFrame />);
    expect(screen.getByRole("heading", { level: 1, name: "Paper first" })).toBeDefined();
    expect(screen.getByText("Quote")).toBeDefined();
    expect(screen.getByText("A talk")).toBeDefined();
    expect(screen.getByText(/Kept words/).textContent).toBe("Kept words\n\non two lines");
  });

  it("shows nothing kept for another writer or another note", () => {
    localStorage.setItem(
      `hone:note:u2:w1:${id}`,
      JSON.stringify({ title: "Someone else's", kind: "idea", source: "", body: "" }),
    );
    render(<NoteFrame />);
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
