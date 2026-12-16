import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pick } from "@/test/pick";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/notecards",
}));

const { NoteFilters, focusNoteSearch } = await import("./note-filters");

const tags = [
  { id: "t1", name: "paper" },
  { id: "t2", name: "writing" },
];

beforeEach(() => push.mockClear());
afterEach(cleanup);

describe("NoteFilters", () => {
  it("shows the current filters", () => {
    render(<NoteFilters tags={tags} current={{ kind: "quote", tagId: "t2", search: "notebook" }} />);

    expect(screen.getByRole("combobox", { name: "Filter by kind" }).textContent).toContain("Quote");
    expect(screen.getByRole("combobox", { name: "Filter by tag" }).textContent).toContain("writing");
    expect((screen.getByRole("searchbox", { name: "Search notes" }) as HTMLInputElement).value).toBe("notebook");
  });

  it("starts with the cursor in the search field when asked to, and not otherwise", () => {
    render(<NoteFilters tags={tags} current={{}} />);
    expect(document.activeElement).not.toBe(screen.getByRole("searchbox", { name: "Search notes" }));
    cleanup();

    render(<NoteFilters tags={tags} current={{}} focusSearch />);
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search notes" }));
  });

  it("lets Search notes put the cursor in the field while the filters are on screen, and not after", () => {
    expect(focusNoteSearch()).toBe(false);
    render(<NoteFilters tags={tags} current={{}} />);
    expect(focusNoteSearch()).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search notes" }));
    cleanup();
    expect(focusNoteSearch()).toBe(false);
  });

  it("puts a search in the URL, keeping the other filters", () => {
    render(<NoteFilters tags={tags} current={{ kind: "idea" }} />);

    const search = screen.getByRole("searchbox", { name: "Search notes" });
    fireEvent.change(search, { target: { value: " train " } });
    fireEvent.submit(search);

    expect(push).toHaveBeenCalledWith("/notecards?kind=idea&q=train");
  });

  it("clears the search", () => {
    render(<NoteFilters tags={tags} current={{ search: "train" }} />);

    const search = screen.getByRole("searchbox", { name: "Search notes" });
    fireEvent.change(search, { target: { value: "" } });
    fireEvent.submit(search);

    expect(push).toHaveBeenCalledWith("/notecards");
  });

  it("filters by kind and by tag", async () => {
    render(<NoteFilters tags={tags} current={{ search: "train" }} />);

    await pick("Filter by kind", "Question");
    expect(push).toHaveBeenLastCalledWith("/notecards?kind=question&q=train");

    await pick("Filter by tag", "paper");
    expect(push).toHaveBeenLastCalledWith("/notecards?tag=t1&q=train");
  });

  it("goes back to all kinds and all tags", async () => {
    render(<NoteFilters tags={tags} current={{ kind: "idea", tagId: "t1" }} />);

    await pick("Filter by kind", "All kinds");
    expect(push).toHaveBeenLastCalledWith("/notecards?tag=t1");

    await pick("Filter by tag", "All tags");
    expect(push).toHaveBeenLastCalledWith("/notecards?kind=idea");
  });
});
