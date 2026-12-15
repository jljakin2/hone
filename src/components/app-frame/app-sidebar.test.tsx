import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { stubMatchMedia } from "@/test/match-media";

let pathname = "/inbox";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const { AppSidebar } = await import("./app-sidebar");

let media: ReturnType<typeof stubMatchMedia>;
beforeEach(() => {
  pathname = "/inbox";
  media = stubMatchMedia(false);
  document.cookie = "sidebar_state=; max-age=0; path=/";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderSidebar(defaultOpen = true) {
  const signOut = vi.fn(async () => {});
  render(
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar workspaceName="My workspace" memberEmail="you@example.com" signOut={signOut} />
      <SidebarTrigger aria-label="Toggle sidebar" />
    </SidebarProvider>,
  );
  return { signOut };
}

function sidebarState() {
  return document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state");
}

describe("AppSidebar", () => {
  it("holds the workspace, search, new note, the sections, the members, Import notes and Export notes", () => {
    renderSidebar();

    expect(screen.getByRole("link", { name: /My workspace/ }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Search notes" }).getAttribute("href")).toBe("/notecards");
    expect(screen.getByRole("link", { name: "New note" }).getAttribute("href")).toBe("/notes/new");

    const sections = within(screen.getByRole("navigation", { name: "Sections" }));
    expect(sections.getByRole("link", { name: "Inbox" }).getAttribute("aria-current")).toBe("page");
    expect(sections.getByRole("link", { name: "Notecards" }).getAttribute("aria-current")).toBeNull();
    expect(sections.getByRole("link", { name: "Essays" }).getAttribute("href")).toBe("/essays");

    expect(screen.getByText("you@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Import notes" }).getAttribute("href")).toBe("/import");
    expect(screen.getByRole("link", { name: "Export notes" }).getAttribute("href")).toBe("/export");
  });

  it("marks Essays as the current section on a piece's own pages", () => {
    pathname = "/pieces/4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
    renderSidebar();
    const sections = within(screen.getByRole("navigation", { name: "Sections" }));
    expect(sections.getByRole("link", { name: "Essays" }).getAttribute("aria-current")).toBe("page");
    expect(sections.getByRole("link", { name: "Inbox" }).getAttribute("aria-current")).toBeNull();
  });

  it("collapses to a rail and remembers it, by button or by Ctrl+B", () => {
    renderSidebar();
    expect(sidebarState()).toBe("expanded");

    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    expect(sidebarState()).toBe("collapsed");
    expect(document.cookie).toContain("sidebar_state=false");

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(sidebarState()).toBe("expanded");
    expect(document.cookie).toContain("sidebar_state=true");
  });

  it("starts collapsed when the writer left it so", () => {
    renderSidebar(false);
    expect(sidebarState()).toBe("collapsed");
  });

  it("opens as a sheet on a phone and closes once a section is picked", async () => {
    media.set(true);
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("link", { name: "Notecards" }));

    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
