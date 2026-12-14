import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { stubMatchMedia } from "@/test/match-media";

import { FrameSkeleton } from "./frame-skeleton";

beforeEach(() => stubMatchMedia(false));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function sidebarState() {
  return document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state");
}

describe("FrameSkeleton", () => {
  it("holds the frame's shape, with the sidebar open, while the frame loads", () => {
    render(
      <SidebarProvider>
        <FrameSkeleton />
      </SidebarProvider>,
    );

    expect(sidebarState()).toBe("expanded");
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(5);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows the icon rail when the writer left the sidebar collapsed", () => {
    render(
      <SidebarProvider defaultOpen={false}>
        <FrameSkeleton />
      </SidebarProvider>,
    );

    expect(sidebarState()).toBe("collapsed");
  });
});

describe("FrameSkeleton before the cookie is read", () => {
  afterEach(() => {
    document.cookie = "sidebar_state=; max-age=0; path=/";
  });

  function runScript() {
    const script = document.querySelector("script[data-sidebar-cookie]");
    // jsdom does not run scripts React renders; run it as the browser would,
    // with the script as the current one.
    new Function("currentScript", script!.textContent!.replace("document.currentScript", "currentScript"))(script);
  }

  it("folds to the icon rail before it is painted when the writer left it collapsed", () => {
    render(
      <SidebarProvider>
        <FrameSkeleton />
      </SidebarProvider>,
    );
    document.cookie = "sidebar_state=false; path=/";
    runScript();

    const sidebar = document.querySelector('[data-slot="sidebar"]')!;
    expect(sidebar.getAttribute("data-state")).toBe("collapsed");
    expect(sidebar.getAttribute("data-collapsible")).toBe("icon");
  });

  it("stays open otherwise", () => {
    render(
      <SidebarProvider>
        <FrameSkeleton />
      </SidebarProvider>,
    );
    document.cookie = "sidebar_state=true; path=/";
    runScript();

    expect(sidebarState()).toBe("expanded");
  });
});
