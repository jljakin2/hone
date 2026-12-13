import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { sampleNotes } from "@/lib/sample-notes";

import { ShellA } from "./shell-a";

afterEach(cleanup);

function sidebar() {
  return within(screen.getByTestId("shell-a-sidebar"));
}

describe("shell option A, the Linear frame", () => {
  it("puts the workspace, search and new note at the top of the sidebar", () => {
    render(<ShellA />);

    expect(sidebar().getByText("Sample workspace")).toBeTruthy();
    expect(sidebar().getByRole("button", { name: "Search" })).toBeTruthy();
    expect(sidebar().getByRole("button", { name: "New note" })).toBeTruthy();
  });

  it("lists the main sections Inbox, Notecards and Essays in the sidebar", () => {
    render(<ShellA />);

    const nav = sidebar().getByRole("navigation", { name: "Sections" });
    const names = within(nav)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(names).toEqual(["Inbox", "Notecards", "Essays"]);
  });

  it("holds a place for a second workspace member under Members", () => {
    render(<ShellA />);

    const members = sidebar().getByRole("region", { name: "Members" });
    expect(within(members).getByText("You")).toBeTruthy();
    expect(within(members).getByText("Room for a second member")).toBeTruthy();
  });

  it("shows the sample notes as a list and the first one open", () => {
    render(<ShellA />);

    const list = screen.getByRole("list", { name: "Notecards" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(sampleNotes.length);

    const note = screen.getByRole("article");
    expect(within(note).getByRole("heading", { level: 1 }).textContent).toBe(
      sampleNotes[0].title,
    );
  });

  it("opens a note picked from the list and returns to the list on a phone", () => {
    render(<ShellA />);
    const shell = screen.getByTestId("shell-a");
    expect(shell.getAttribute("data-view")).toBe("list");

    fireEvent.click(screen.getByRole("button", { name: sampleNotes[2].title }));

    expect(shell.getAttribute("data-view")).toBe("note");
    expect(
      within(screen.getByRole("article")).getByRole("heading", { level: 1 }).textContent,
    ).toBe(sampleNotes[2].title);

    fireEvent.click(screen.getByRole("button", { name: "Back to Notecards" }));
    expect(shell.getAttribute("data-view")).toBe("list");
  });

  it("gives phones a menu button that opens the same sidebar", () => {
    render(<ShellA />);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));

    const sheet = within(screen.getByRole("dialog"));
    expect(sheet.getByText("Sample workspace")).toBeTruthy();
    expect(sheet.getByRole("navigation", { name: "Sections" })).toBeTruthy();
    expect(sheet.getByRole("region", { name: "Members" })).toBeTruthy();
  });

  it("closes the phone menu when a section is picked", async () => {
    render(<ShellA />);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = within(screen.getByRole("dialog"));
    fireEvent.click(sheet.getByRole("link", { name: "Inbox" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
