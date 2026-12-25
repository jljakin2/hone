import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StepBar } from "./step-bar";

afterEach(cleanup);

function steps() {
  return within(screen.getByRole("navigation", { name: "Steps" }));
}

describe("StepBar", () => {
  it("links every step and marks the current one", () => {
    render(<StepBar pieceId="p1" current="Gather" />);

    expect(steps().getByRole("link", { name: "Ideas" }).getAttribute("href")).toBe("/pieces/p1");
    expect(steps().getByRole("link", { name: "Ideas" }).getAttribute("aria-current")).toBeNull();
    const gather = steps().getByRole("link", { name: "Gather" });
    expect(gather.getAttribute("href")).toBe("/pieces/p1/gather");
    expect(gather.getAttribute("aria-current")).toBe("step");
    expect(steps().getByRole("link", { name: "Arrange" }).getAttribute("href")).toBe("/pieces/p1/arrange");
    expect(steps().getByRole("link", { name: "Write" }).getAttribute("href")).toBe("/pieces/p1/write");
    expect(steps().getAllByRole("link")).toHaveLength(4);
  });
});
