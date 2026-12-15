import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { GatheredNotes } from "./gathered-notes";

afterEach(cleanup);

describe("GatheredNotes", () => {
  it("opens each gathered note with the way back to the piece", () => {
    render(
      <GatheredNotes
        pieceId="p1"
        notes={[
          { id: "n1", title: "A claim is a bet", kind: "idea" },
          { id: "n2", title: "Untitled thought", kind: null },
        ]}
      />,
    );
    const link = screen.getByRole("link", { name: /A claim is a bet/ });
    expect(link.getAttribute("href")).toBe("/notes/n1?piece=p1");
    expect(link.textContent).toContain("Idea");
    expect(screen.getByRole("link", { name: "Untitled thought" })).toBeTruthy();
  });

  it("says when nothing is gathered yet", () => {
    render(<GatheredNotes pieceId="p1" notes={[]} />);
    expect(screen.getByText("No notes gathered yet.")).toBeTruthy();
  });
});
