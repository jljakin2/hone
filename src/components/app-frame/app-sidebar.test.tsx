import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { stubMatchMedia } from "@/test/match-media";

import { MarkPlace } from "./place";

let pathname = "/inbox";
const leave = vi.fn(async () => {});
vi.mock("@/lib/auth/leave", () => ({ leave: () => leave() }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }));

const { AppSidebar } = await import("./app-sidebar");
const { showInboxCount } = await import("@/components/inbox/inbox-count");
const { NoteFilters } = await import("@/components/notes/note-filters");
const { onOpenCapture } = await import("@/components/inbox/editable");

let media: ReturnType<typeof stubMatchMedia>;
beforeEach(() => {
  pathname = "/inbox";
  leave.mockClear();
  media = stubMatchMedia(false);
  localStorage.clear();
  document.documentElement.className = "";
  document.cookie = "sidebar_state=; max-age=0; path=/";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pieces = [
  { id: "p1", claim: "Think on paper first" },
  { id: "p2", claim: "" },
];

function renderSidebar({ defaultOpen = true, page = null as React.ReactNode, inboxCount = 3 } = {}) {
  render(
    <ThemeProvider attribute="class">
      <SidebarProvider defaultOpen={defaultOpen}>
        <AppSidebar
          workspaceName="My workspace"
          memberEmail="you@example.com"
          inboxCount={inboxCount}
          pieces={pieces}
        />
        <SidebarTrigger aria-label="Toggle sidebar" />
        {page}
      </SidebarProvider>
    </ThemeProvider>,
  );
}

function sidebarState() {
  return document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state");
}

const sections = () => within(screen.getByRole("navigation", { name: "Sections" }));

async function openWorkspaceMenu() {
  fireEvent.click(screen.getByRole("button", { name: "My workspace, workspace menu" }));
  return screen.findByRole("menu");
}

describe("AppSidebar", () => {
  it("puts the workspace menu first, then new note and search, then the places", () => {
    renderSidebar();

    const rows = [...document.querySelectorAll('[data-sidebar="menu-button"]')].map(
      (row) => row.getAttribute("aria-label") ?? row.textContent,
    );
    expect(rows).toEqual(["My workspace, workspace menu", "New note", "Search notes", "Home", "Inbox", "Notecards", "Essays"]);
    expect(screen.getByRole("link", { name: "New note" }).getAttribute("href")).toBe("/inbox?new");
    expect(screen.getByRole("link", { name: "Search notes" }).getAttribute("href")).toBe("/notecards?search");
    expect(sections().getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
    expect(document.querySelector('[data-slot="sidebar-footer"]')).toBeNull();
  });

  it("New note opens the capture in place on a click, and leaves a Cmd, Ctrl, Shift or middle click to open it elsewhere", () => {
    const open = vi.fn();
    const stop = onOpenCapture(open);
    try {
      renderSidebar();
      const link = screen.getByRole("link", { name: "New note" });
      const click = (init: MouseEventInit) => {
        const event = new MouseEvent(init.button === 1 ? "auxclick" : "click", { bubbles: true, cancelable: true, ...init });
        link.dispatchEvent(event);
        return event.defaultPrevented;
      };
      for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { button: 1 }]) {
        expect(click(init)).toBe(false);
      }
      expect(open).not.toHaveBeenCalled();
      expect(click({})).toBe(true);
      expect(open).toHaveBeenCalledTimes(1);
    } finally {
      stop();
    }
  });

  it("on Notecards, Search notes puts the cursor in the field on screen without going anywhere", () => {
    pathname = "/notecards";
    renderSidebar({ page: <NoteFilters tags={[]} current={{}} /> });
    const link = screen.getByRole("link", { name: "Search notes" });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: "Search notes" }));
  });

  it("on Notecards with no search field on screen, Search notes still goes to the search", () => {
    pathname = "/notecards";
    renderSidebar();
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    screen.getByRole("link", { name: "Search notes" }).dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("shows how many notes wait in the inbox, and nothing when none do", () => {
    renderSidebar();
    expect(document.querySelector('[data-slot="sidebar-menu-badge"]')?.textContent).toBe("3 waiting");
    cleanup();

    renderSidebar({ inboxCount: 0 });
    expect(document.querySelector('[data-slot="sidebar-menu-badge"]')).toBeNull();
  });

  it("follows the inbox's own count while the inbox is open, and the server's otherwise", () => {
    renderSidebar();
    const badge = () => document.querySelector('[data-slot="sidebar-menu-badge"]')?.textContent;
    act(() => showInboxCount(5));
    expect(badge()).toBe("5 waiting");
    act(() => showInboxCount(0));
    expect(badge()).toBeUndefined();
    act(() => showInboxCount(null));
    expect(badge()).toBe("3 waiting");
  });

  it("lists the essays in progress under Essays, an essay with no claim marked as such", () => {
    renderSidebar();
    const essays = within(screen.getByRole("list", { name: "Essays in progress" }));
    expect(essays.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Think on paper first", "/pieces/p1"],
      ["No claim yet", "/pieces/p2"],
    ]);
  });

  it("marks the place for the address", () => {
    renderSidebar();
    expect(sections().getByRole("link", { name: "Inbox" }).getAttribute("aria-current")).toBe("page");
    expect(sections().getByRole("link", { name: "Notecards" }).getAttribute("aria-current")).toBeNull();
  });

  it("on a piece's pages marks Essays, and the piece itself as the page", () => {
    pathname = "/pieces/p1/write";
    renderSidebar();
    expect(sections().getByRole("link", { name: "Essays" }).hasAttribute("data-active")).toBe(true);
    expect(sections().getByRole("link", { name: "Essays" }).getAttribute("aria-current")).toBeNull();
    expect(sections().getByRole("link", { name: "Think on paper first" }).getAttribute("aria-current")).toBe("page");
  });

  it("marks Essays as the page on a piece that is not listed under it, and when starting one", () => {
    for (const path of ["/pieces/new", "/pieces/p9/gather"]) {
      pathname = path;
      renderSidebar();
      expect(sections().getByRole("link", { name: "Essays" }).getAttribute("aria-current"), path).toBe("page");
      cleanup();
    }
  });

  it("marks the place a page names for itself, such as a note filed in the inbox, until the page goes", () => {
    pathname = "/notes/n1";
    renderSidebar({ page: <MarkPlace place="inbox" /> });
    expect(sections().getByRole("link", { name: "Inbox" }).getAttribute("aria-current")).toBe("page");
    cleanup();

    renderSidebar();
    expect(document.querySelector('a[aria-current="page"]')).toBeNull();
  });

  it("marks the workspace menu on the pages reached from it", () => {
    pathname = "/export";
    renderSidebar();
    expect(screen.getByRole("button", { name: /workspace menu/ }).hasAttribute("data-active")).toBe(true);
  });

  it("holds members, import, export, theme and sign out in the workspace menu", async () => {
    renderSidebar();
    const menu = await openWorkspaceMenu();

    expect(menu.textContent).toContain("you@example.com");
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Members",
      "Import notes",
      "Export notes",
      "Theme",
      "Sign out",
    ]);
    expect(within(menu).getByRole("menuitem", { name: "Import notes" }).getAttribute("href")).toBe("/import");
    expect(within(menu).getByRole("menuitem", { name: "Export notes" }).getAttribute("href")).toBe("/export");

    fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    await vi.waitFor(() => expect(leave).toHaveBeenCalledOnce());
  });

  it("lists the members, each with their role", async () => {
    renderSidebar();
    const menu = await openWorkspaceMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Members" }));

    const members = (await screen.findAllByRole("menu")).find((one) => one.textContent?.includes("Owner"));
    expect(members?.textContent).toContain("you@example.com");
  });

  it("keeps the theme on this device and applies it to the page", async () => {
    renderSidebar();
    const menu = await openWorkspaceMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Theme" }));

    const choices = await screen.findAllByRole("menuitemradio");
    expect(choices.map((choice) => choice.textContent)).toEqual(["Light", "Dark", "System"]);
    expect(screen.getByRole("menuitemradio", { name: "System" }).getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" })));

    expect(localStorage.getItem("theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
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
    renderSidebar({ defaultOpen: false });
    expect(sidebarState()).toBe("collapsed");
  });

  it("opens as a sheet on a phone and closes once a place, or a choice in the menu, is picked", async () => {
    media.set(true);
    renderSidebar();

    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    let sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("link", { name: "Notecards" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: /workspace menu/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Import notes" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
