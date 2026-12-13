import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { shellOptions } from "@/components/shell/references";

import ShellComparison from "./page";

afterEach(cleanup);

function optionSection(name: RegExp) {
  return within(screen.getByRole("region", { name }));
}

describe("shell comparison page", () => {
  it("shows both options", () => {
    render(<ShellComparison />);

    expect(screen.getByRole("region", { name: /Option A/ })).toBeTruthy();
    expect(screen.getByRole("region", { name: /Option B/ })).toBeTruthy();
  });

  it.each([
    ["A", "/shell/a"],
    ["B", "/shell/b"],
  ])("frames option %s at desktop and phone width from its real route", (letter, href) => {
    render(<ShellComparison />);
    const section = optionSection(new RegExp(`Option ${letter}`));

    const desktop = section.getByTitle(`Option ${letter} at desktop width`);
    const phone = section.getByTitle(`Option ${letter} at phone width`);
    expect(desktop.getAttribute("src")).toBe(href);
    expect(phone.getAttribute("src")).toBe(href);
    expect(phone.getAttribute("width")).toBe("390");
  });

  it.each(["A", "B"])(
    "lists option %s's Mobbin references, Linear among them, each with what was taken",
    (letter) => {
      render(<ShellComparison />);
      const section = optionSection(new RegExp(`Option ${letter}`));
      const refs = within(section.getByRole("list", { name: "Mobbin references" }));

      const items = refs.getAllByRole("listitem");
      expect(items.length).toBeGreaterThanOrEqual(3);
      for (const item of items) {
        const link = within(item).getByRole("link");
        expect(link.getAttribute("href")).toMatch(/^https:\/\/mobbin\.com\/screens\//);
        expect(within(item).getByTestId("taken").textContent?.length).toBeGreaterThan(10);
      }
      expect(refs.getAllByRole("link", { name: /^Linear/ }).length).toBeGreaterThan(0);
    },
  );

  it("keeps every option's reference list in step with the data", () => {
    render(<ShellComparison />);

    for (const option of shellOptions) {
      const section = optionSection(new RegExp(`Option ${option.letter}`));
      expect(section.getAllByRole("listitem")).toHaveLength(option.references.length);
    }
  });
});
