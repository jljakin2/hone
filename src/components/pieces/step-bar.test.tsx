import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PieceSteps, StepBar } from "./step-bar";

const segment = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("next/navigation", () => ({ useSelectedLayoutSegment: () => segment.current }));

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

describe("PieceSteps", () => {
  it("marks the step the page is on", () => {
    segment.current = null;
    render(<PieceSteps pieceId="p1" />);
    expect(steps().getByRole("link", { name: "Ideas" }).getAttribute("aria-current")).toBe("step");
    cleanup();

    segment.current = "gather";
    render(<PieceSteps pieceId="p1" />);
    expect(steps().getByRole("link", { name: "Gather" }).getAttribute("aria-current")).toBe("step");
    cleanup();

    segment.current = "arrange";
    render(<PieceSteps pieceId="p1" />);
    expect(steps().getByRole("link", { name: "Arrange" }).getAttribute("aria-current")).toBe("step");
    cleanup();

    segment.current = "write";
    render(<PieceSteps pieceId="p1" />);
    expect(steps().getByRole("link", { name: "Write" }).getAttribute("aria-current")).toBe("step");
  });
});
