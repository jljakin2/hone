import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/workspace/workspace", () => ({
  Workspace: () => <h1>My workspace</h1>,
}));

const { default: Home } = await import("./page");

afterEach(cleanup);

describe("home page", () => {
  it("shows the workspace", () => {
    render(<Home />);

    expect(screen.getByRole("heading", { level: 1, name: "My workspace" })).toBeTruthy();
  });

  it("links to the app shell options", () => {
    render(<Home />);

    const link = screen.getByRole("link", { name: "Compare the app shell options" });
    expect(link.getAttribute("href")).toBe("/shell");
  });
});
