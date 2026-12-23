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

beforeEach(() => {
  pathname = "/inbox";
  leave.mockClear();
  stubMatchMedia(false);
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

  it("starts collapsed when the writer left it so", () => {
    renderSidebar({ defaultOpen: false });
    expect(sidebarState()).toBe("collapsed");
  });
});
