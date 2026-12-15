import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { StepBar } from "./step-bar";

afterEach(cleanup);

describe("StepBar", () => {
  it("shows the four steps, with only the current one ready", () => {
    render(<StepBar current="Ideas" />);
    const steps = within(screen.getByRole("navigation", { name: "Steps" }));

    expect(steps.getByText("Ideas").getAttribute("aria-current")).toBe("step");
    for (const step of ["Gather", "Arrange", "Write"]) {
      expect(steps.getByText(step).getAttribute("aria-disabled")).toBe("true");
    }
    expect(steps.queryAllByRole("link")).toHaveLength(0);
  });
});
