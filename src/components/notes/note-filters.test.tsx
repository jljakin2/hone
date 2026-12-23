import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pick } from "@/test/pick";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/notecards",
}));

const { NoteFilters } = await import("./note-filters");

const tags = [
  { id: "t1", name: "paper" },
  { id: "t2", name: "writing" },
];

beforeEach(() => push.mockClear());
afterEach(cleanup);

describe("NoteFilters", () => {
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
