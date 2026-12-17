import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { stubMatchMedia } from "@/test/match-media";

import { FoldIfCollapsed, leftCollapsed, PageSkeleton, SidebarSkeleton } from "./frame-skeleton";

beforeEach(() => stubMatchMedia(false));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function sidebarState() {
  return document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state");
}

describe("SidebarSkeleton", () => {
  it("holds the sidebar's shape, open or as the icon rail, with nothing to click", () => {
    render(
      <SidebarProvider>
        <SidebarSkeleton />
      </SidebarProvider>,
    );
    expect(sidebarState()).toBe("expanded");
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(5);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    render(
      <SidebarProvider defaultOpen={false}>
        <SidebarSkeleton />
      </SidebarProvider>,
    );
    expect(sidebarState()).toBe("collapsed");
  });
});

describe("PageSkeleton", () => {
  it("holds the page's space without a spinner", () => {
    render(<PageSkeleton />);
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(2);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("FoldIfCollapsed", () => {
  afterEach(() => {
    document.cookie = "sidebar_state=; max-age=0; path=/";
  });

  function runScript() {
    const script = document.querySelector("script[data-sidebar-cookie]");
    // jsdom does not run scripts React renders; run it as the browser would,
    // with the script as the current one.
    new Function("currentScript", script!.textContent!.replace("document.currentScript", "currentScript"))(script);
  }

  function renderOpen() {
    render(
      <SidebarProvider>
        <SidebarSkeleton />
        <FoldIfCollapsed />
      </SidebarProvider>,
    );
  }

  it("folds the sidebar to the icon rail before it is painted when the writer left it collapsed", () => {
    renderOpen();
    document.cookie = "sidebar_state=false; path=/";
    runScript();

    const sidebar = document.querySelector('[data-slot="sidebar"]')!;
    expect(sidebar.getAttribute("data-state")).toBe("collapsed");
    expect(sidebar.getAttribute("data-collapsible")).toBe("icon");
  });

  it("leaves it open otherwise", () => {
    renderOpen();
    document.cookie = "sidebar_state=true; path=/";
    runScript();

    expect(sidebarState()).toBe("expanded");
  });

  it("reads the cookie the same way in the script and in the app", () => {
    expect(leftCollapsed("a=1; sidebar_state=false")).toBe(true);
    expect(leftCollapsed("sidebar_state=false; a=1")).toBe(true);
    expect(leftCollapsed("sidebar_state=true")).toBe(false);
    expect(leftCollapsed("my_sidebar_state=false")).toBe(false);
    expect(leftCollapsed("")).toBe(false);
  });
});
