import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/home-screen/home", () => ({
  Home: () => <p>The writer’s work</p>,
  HomeSkeleton: () => null,
}));

const { default: HomePage, metadata } = await import("./page");

afterEach(cleanup);

describe("home page", () => {
  it("is named Home, on the page and in the tab", () => {
    render(<HomePage />);

    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeTruthy();
    expect(screen.getByText("The writer’s work")).toBeTruthy();
    expect(metadata.title).toBe("Home · Hone");
  });
});
