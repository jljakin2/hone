import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PieceList } from "./piece-list";

afterEach(cleanup);

describe("PieceList", () => {
  it("lists each piece by its claim with its counts, opening the piece", () => {
    render(
      <PieceList
        pieces={[
          { id: "p1", claim: "Writing is thinking", updatedAt: "2026-12-15T09:00:00Z", ideaCount: 1, noteCount: 2, step: "Gather" },
          { id: "p2", claim: "", updatedAt: "2026-12-14T09:00:00Z", ideaCount: 0, noteCount: 1, step: "Gather" },
        ]}
      />,
    );
    const links = within(screen.getByRole("list", { name: "Pieces" })).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/pieces/p1", "/pieces/p2"]);
    expect(links[0].textContent).toContain("Writing is thinking");
    expect(links[0].textContent).toContain("1 idea");
    expect(links[0].textContent).toContain("2 notes gathered");
    expect(links[0].textContent).toContain("15 Dec 2026");
    expect(links[1].textContent).toContain("No claim yet");
    expect(links[1].textContent).toContain("0 ideas");
    expect(links[1].textContent).toContain("1 note gathered");
  });

  it("says when there are no pieces", () => {
    render(<PieceList pieces={[]} />);
    expect(screen.getByText(/No pieces yet/)).toBeTruthy();
  });
});
