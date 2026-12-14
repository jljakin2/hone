import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/auth/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/components/workspace/workspace", () => ({
  Workspace: () => <h1>My workspace</h1>,
}));

const { default: Home } = await import("./page");

afterEach(cleanup);

describe("home page", () => {
  it("shows the workspace under a header with Hone and a way to sign out", () => {
    render(<Home />);

    expect(screen.getByRole("banner").textContent).toContain("Hone");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "My workspace" })).toBeTruthy();
  });

  it("links to the app shell options", () => {
    render(<Home />);

    const link = screen.getByRole("link", { name: "Compare the app shell options" });
    expect(link.getAttribute("href")).toBe("/shell");
  });
});
