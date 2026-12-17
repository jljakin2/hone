import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Device } from "./device";
import { NeedsAComputer, QuickSteps, WhereIsMyVault } from "./vault-guide";

const computer = (os: Device["os"]): Device => ({ os, phone: false, canPickFolder: true });
const phone = (os: Device["os"]): Device => ({ os, phone: true, canPickFolder: true });

const quickSteps = () => within(screen.getByRole("list", { name: "The fastest way in" })).getAllByRole("listitem");
const headings = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

afterEach(cleanup);

describe("QuickSteps", () => {
  it("names the Mac's menu item on a Mac", () => {
    render(<QuickSteps device={computer("mac")} />);
    expect(quickSteps().map((step) => step.textContent)).toEqual([
      "In Obsidian, right-click any note and choose Reveal in Finder.",
      "Drag your vault folder onto this page, or press Choose a folder and pick it. It has your vault’s name, shown at the bottom left of Obsidian.",
    ]);
  });

  it("names Windows' menu item on Windows", () => {
    render(<QuickSteps device={computer("windows")} />);
    expect(quickSteps()[0].textContent).toBe("In Obsidian, right-click any note and choose Show in system explorer.");
  });

  it("names both before the computer is known", () => {
    render(<QuickSteps device={null} />);
    expect(quickSteps()[0].textContent).toBe(
      "In Obsidian, right-click any note and choose Reveal in Finder (Show in system explorer on Windows).",
    );
  });

  it("gives an iPhone the picker steps with iCloud's folder", () => {
    render(<QuickSteps device={phone("ios")} />);
    expect(screen.getByText("A computer is the surest way to bring in a vault.")).toBeTruthy();
    expect(quickSteps()[1].textContent).toContain("iCloud Drive → Obsidian");
  });

  it("leaves iCloud out of an Android phone's steps", () => {
    render(<QuickSteps device={phone("other")} />);
    expect(quickSteps()[1].textContent).toBe("Pick the folder with your vault’s name.");
  });
});

describe("WhereIsMyVault", () => {
  it("opens in place and closes again", () => {
    render(<WhereIsMyVault device={computer("mac")} />);
    const toggle = screen.getByRole("button", { name: "Where is my vault?" });
    expect(screen.queryByRole("region", { name: "Where is my vault?" })).toBeNull();

    fireEvent.click(toggle);
    expect(screen.getByRole("region", { name: "Where is my vault?" })).toBeTruthy();

    fireEvent.click(toggle);
    expect(screen.queryByRole("region", { name: "Where is my vault?" })).toBeNull();
  });

  it("puts the Mac first on a Mac, with Copy path, the keys and iCloud's hidden folder", () => {
    render(<WhereIsMyVault device={computer("mac")} />);
    fireEvent.click(screen.getByRole("button", { name: "Where is my vault?" }));

    expect(headings()).toEqual(["From inside Obsidian", "On a Mac", "On Windows", "Synced with iCloud"]);
    const guide = screen.getByRole("region", { name: "Where is my vault?" });
    expect(guide.textContent).toContain("Copy path");
    expect(guide.textContent).toContain("iCloud Drive → Obsidian");
    expect(guide.textContent).toContain("~/Library/Mobile Documents/iCloud~md~obsidian/Documents");
    expect(guide.querySelector("kbd")?.textContent).toBe("⌘ Shift G");
  });

  it("puts Windows first on Windows", () => {
    render(<WhereIsMyVault device={computer("windows")} />);
    fireEvent.click(screen.getByRole("button", { name: "Where is my vault?" }));
    expect(headings()).toEqual(["From inside Obsidian", "On Windows", "On a Mac", "Synced with iCloud"]);
  });
});

describe("NeedsAComputer", () => {
  it("says plainly that a vault needs a computer", () => {
    render(<NeedsAComputer />);
    expect(screen.getByText("Bringing in a vault needs a computer.")).toBeTruthy();
  });
});
