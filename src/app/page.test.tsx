import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import Home from "./page";

afterEach(cleanup);

describe("home page", () => {
  it("shows the name Hone as the page heading", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hone");
  });

  it("says in one line what Hone is", () => {
    render(<Home />);

    expect(
      screen.getByText(
        "A writing tool for people who want to keep thinking for themselves.",
      ),
    ).toBeTruthy();
  });

  it("uses a shadcn component to say it is not usable yet", () => {
    render(<Home />);

    const badge = screen.getByText("Not usable yet");
    expect(badge.getAttribute("data-slot")).toBe("badge");
  });

  it("links to the app shell options", () => {
    render(<Home />);

    const link = screen.getByRole("link", { name: "Compare the app shell options" });
    expect(link.getAttribute("href")).toBe("/shell");
  });
});
