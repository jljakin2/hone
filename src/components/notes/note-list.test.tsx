import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ListSkeleton } from "./list-skeleton";
import { NoteList } from "./note-list";

afterEach(cleanup);

describe("NoteList", () => {
  it("links each note with its kind, date and tags", () => {
    render(
      <NoteList
        empty="Nothing here."
        notes={[
          {
            id: "n1",
            title: "The notebook on the train",
            kind: "story",
            createdAt: "2026-12-08T10:00:00Z",
            tags: [
              { id: "t1", name: "paper" },
              { id: "t2", name: "writing" },
            ],
          },
          { id: "n2", title: "Unfiled", kind: null, createdAt: "2026-12-09T10:00:00Z", tags: [] },
        ]}
      />,
    );

    const items = within(screen.getByRole("list", { name: "Notes" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);

    const first = within(items[0]).getByRole("link");
    expect(first.getAttribute("href")).toBe("/notes/n1");
    expect(first.textContent).toBe("The notebook on the trainStory·8 Dec 2026·paper, writing");
    expect(within(items[1]).getByRole("link").textContent).toBe("Unfiled9 Dec 2026");
  });

  it("says when there is nothing to list", () => {
    render(<NoteList notes={[]} empty="Nothing here." />);

    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });

  it("has a quiet placeholder while loading", () => {
    const { container } = render(<ListSkeleton />);
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(6);
  });
});
