import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { layoutStones } from "@/lib/notes/stones";

import { SteppingStones } from "./stepping-stones";

afterEach(cleanup);

const centre = { id: "c", title: "Writing is thinking" };
const note = (id: string, title = `Note ${id}`) => ({ id, title });

describe("SteppingStones", () => {
  it("says how to start when the note has no links", () => {
    render(<SteppingStones stones={layoutStones(centre, [], [])} />);
    expect(screen.getByText(/No stepping stones yet/)).toBeTruthy();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("shows this note, titled near stones and named far stones, each far one opening its note", () => {
    render(
      <SteppingStones
        stones={layoutStones(centre, [note("a", "Drafts stall")], [{ from: "a", to: note("x", "A claim is a bet") }])}
      />,
    );

    expect(screen.getByText("Writing is thinking")).toBeTruthy();
    const near = screen.getByRole("list", { name: "Linked to this note" });
    expect(within(near).getByRole("link", { name: "Drafts stall" }).getAttribute("href")).toBe("/notes/a");
    const far = screen.getByRole("list", { name: "One step further" });
    const stone = within(far).getByRole("link", { name: "A claim is a bet" });
    expect(stone.getAttribute("href")).toBe("/notes/x");
    // The far stone's title is its name, not text on the page.
    expect(stone.textContent).toBe("");
    // One line to the near stone, one dashed line on to the far one.
    expect(document.querySelectorAll("line")).toHaveLength(2);
    expect(document.querySelectorAll("line[stroke-dasharray]")).toHaveLength(1);
  });

  it("counts the stones left off", () => {
    const linked = Array.from({ length: 7 }, (_, i) => note(`n${i}`));
    const farLinks = Array.from({ length: 13 }, (_, i) => ({ from: `n${i % 6}`, to: note(`f${i}`) }));
    render(<SteppingStones stones={layoutStones(centre, linked, farLinks)} />);

    expect(screen.getByText("+1 more linked note")).toBeTruthy();
    expect(screen.getByText("+1 more one step further")).toBeTruthy();
  });
});
