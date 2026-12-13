import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { sampleNotes } from "@/lib/sample-notes";

import { ShellB } from "./shell-b";

afterEach(cleanup);

function rail() {
  return within(screen.getByTestId("shell-b-rail"));
}

function tabBar() {
  return within(screen.getByTestId("shell-b-tab-bar"));
}

describe("shell option B, the quiet rail", () => {
  it("names the workspace at the top of the rail", () => {
    render(<ShellB />);

    expect(rail().getByRole("button", { name: "Workspace: Sample workspace" })).toBeTruthy();
  });

  it("names every icon in the rail Inbox, Notecards and Essays", () => {
    render(<ShellB />);

    const nav = rail().getByRole("navigation", { name: "Sections" });
    const names = within(nav)
      .getAllByRole("link")
      .map((link) => link.getAttribute("aria-label"));
    expect(names).toEqual(["Inbox", "Notecards", "Essays"]);
  });

  it("puts search and new note in the command bar above the work", () => {
    render(<ShellB />);

    const bar = within(screen.getByTestId("shell-b-command-bar"));
    expect(bar.getByRole("button", { name: "Search or run a command" })).toBeTruthy();
    expect(bar.getByRole("button", { name: "New note" })).toBeTruthy();
  });

  it("holds a place for a second workspace member at the foot of the rail", () => {
    render(<ShellB />);

    const members = rail().getByRole("group", { name: "Members" });
    expect(within(members).getByLabelText("You")).toBeTruthy();
    expect(within(members).getByLabelText("Room for a second member")).toBeTruthy();
  });

  it("gives phones a tab bar with the sections and search as its own button", () => {
    render(<ShellB />);

    const names = within(tabBar().getByRole("navigation", { name: "Sections" }))
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names).toEqual(["Inbox", "Notecards", "Essays"]);
    expect(tabBar().getByRole("button", { name: "Search" })).toBeTruthy();
  });

  it("keeps the workspace, new note and member place in the phone header", () => {
    render(<ShellB />);

    const header = within(screen.getByTestId("shell-b-phone-header"));
    expect(header.getByText("Sample workspace")).toBeTruthy();
    expect(header.getByRole("button", { name: "New note" })).toBeTruthy();
    expect(header.getByLabelText("Room for a second member")).toBeTruthy();
  });

  it("shows the sample notes as a list and the first one open", () => {
    render(<ShellB />);

    const list = screen.getByRole("list", { name: "Notecards" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(sampleNotes.length);
    expect(
      within(screen.getByRole("article")).getByRole("heading", { level: 1 }).textContent,
    ).toBe(sampleNotes[0].title);
  });

  it("opens a note picked from the list and returns to the list on a phone", () => {
    render(<ShellB />);
    const shell = screen.getByTestId("shell-b");

    fireEvent.click(screen.getByRole("button", { name: sampleNotes[3].title }));

    expect(shell.getAttribute("data-view")).toBe("note");
    expect(
      within(screen.getByRole("article")).getByRole("heading", { level: 1 }).textContent,
    ).toBe(sampleNotes[3].title);

    fireEvent.click(screen.getByRole("button", { name: "Back to Notecards" }));
    expect(shell.getAttribute("data-view")).toBe("list");
  });
});
