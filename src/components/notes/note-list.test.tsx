import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ListSkeleton } from "./list-skeleton";
import { NoteList } from "./note-list";

afterEach(cleanup);

describe("NoteList", () => {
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
