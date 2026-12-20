import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FirstSteps } from "./home-view";

afterEach(cleanup);

describe("FirstSteps", () => {
  it("leads a new writer to a first note, a first piece, or their vault", () => {
    render(<FirstSteps />);

    expect(screen.getByRole("heading", { name: "Start with a thought" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "New note" }).getAttribute("href")).toBe("/inbox?new");
    expect(screen.getByRole("link", { name: "Start a piece" }).getAttribute("href")).toBe("/pieces/new");
    expect(screen.getByRole("link", { name: /Import/ }).getAttribute("href")).toBe("/import");
  });
});
