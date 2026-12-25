import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { isValidElement, Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "@/test/match-media";
import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/notecards",
  useRouter: () => ({ push: vi.fn() }),
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { AppFrame, FrameCapture, FrameSidebar } = await import("./app-frame");
const { SidebarInset, SidebarProvider } = await import("@/components/ui/sidebar");
const { FoldIfCollapsed, PageSkeleton, SidebarSkeleton } = await import("./frame-skeleton");
const { FrameColumn } = await import("./frame-column");
const { keep, keptCaptures } = await import("@/components/inbox/capture-store");

async function renderContent(defaultOpen = true) {
  const [sidebar, capture] = await Promise.all([FrameSidebar(), FrameCapture({})]);
  render(
    <SidebarProvider defaultOpen={defaultOpen}>
      {capture}
      {sidebar}
      <SidebarInset>
        <h1>Notecards</h1>
      </SidebarInset>
    </SidebarProvider>,
  );
}

beforeEach(() => {
  stubMatchMedia(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "sidebar_state=; max-age=0; path=/";
});

function sidebarState() {
  return document.querySelector('[data-slot="sidebar"]')?.getAttribute("data-state");
}

describe("AppFrame", () => {
  it("puts the page beside an open sidebar with the workspace, the inbox count and the essays in progress", async () => {
    fake = fakeSupabase({
      workspaces: { data: { id: "w1", name: "My workspace" } },
      notes: { data: null, count: 2 },
      pieces: { data: [{ id: "p1", claim: "Think on paper first", updated_at: "2026-12-16T00:00:00Z", ideas: [], notes: [], cards: [], paragraphs: [] }] },
    });
    await renderContent();

    expect(sidebarState()).toBe("expanded");
    expect(screen.getByRole("main").textContent).toContain("Notecards");
    expect(screen.getByRole("button", { name: "My workspace, workspace menu" })).toBeTruthy();
    expect(document.querySelector('[data-slot="sidebar-menu-badge"]')?.textContent).toBe("2 waiting");
    expect(screen.getByRole("link", { name: "Think on paper first" }).getAttribute("href")).toBe("/pieces/p1");
    expect(fake.callsTo("pieces", "limit")[0].args).toEqual([5]);
  });

  it("keeps unsaved words in this browser as the signed-in writer's, in their workspace", async () => {
    localStorage.clear();
    fake = fakeSupabase({ workspaces: { data: { id: "w1", name: "My workspace" } }, notes: { data: null, count: 0 }, pieces: { data: [] } });
    await renderContent();
    keep("c1", "Half a thought", "2026-12-16T00:00:00Z");
    expect(Object.keys(localStorage).map((key) => key.split("~")[0])).toEqual(["hone:capture:user-1:w1:c1"]);
    expect(keptCaptures()).toHaveLength(1);
    cleanup();
    expect(keptCaptures()).toEqual([]);
    localStorage.clear();
  });

  it("opens the sidebar as the writer left it, and holds its shape while the sidebar loads", async () => {
    document.cookie = "sidebar_state=false; path=/";
    const frame = AppFrame({ children: null });
    const [sidebar] = frame.props.children;
    expect(isValidElement(sidebar) && sidebar.type).toBe(Suspense);
    const fallback = (sidebar.props as { fallback: React.ReactElement<{ children: React.ReactElement[] }> }).fallback;
    expect(fallback.props.children.map((one) => one.type)).toEqual([SidebarSkeleton, FoldIfCollapsed]);

    render(frame);
    expect(sidebarState()).toBe("collapsed");
    fireEvent.click(screen.getByRole("button", { name: "Toggle sidebar" }));
    await waitFor(() => expect(sidebarState()).toBe("expanded"));
    expect(document.cookie).toContain("sidebar_state=true");
  });

  it("draws the frame at once, without reading anything on the server, and the page once the writer's session is read", () => {
    const frame = AppFrame({ children: <h1>Notecards</h1> });
    const [, inset] = frame.props.children;
    expect(isValidElement(inset) && inset.type).toBe(SidebarInset);
    const [, page] = (inset.props as { children: React.ReactElement[] }).children;
    expect(page.type).toBe(Suspense);
    const boundary = page.props as { fallback: React.ReactElement; children: React.ReactElement<{ children: React.ReactElement }> };
    expect(boundary.fallback.type).toBe(PageSkeleton);
    // Whose captures these are is known before the page inside it runs, and the capture opens on it.
    expect(boundary.children.type).toBe(FrameCapture);
    expect(boundary.children.props.children.type).toBe(FrameColumn);

    render(frame);
    expect(screen.getByRole("button", { name: "Toggle sidebar" })).toBeTruthy();
    expect(screen.getByRole("main").querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(sidebarState()).toBe("expanded");
  });

  it("names a workspace and member it cannot find", async () => {
    fake = fakeSupabase({ workspaces: { data: null }, pieces: { data: [] } }, { sub: "user-1" });
    await renderContent(false);

    expect(sidebarState()).toBe("collapsed");
    fireEvent.click(screen.getByRole("button", { name: "Workspace, workspace menu" }));
    expect((await screen.findByRole("menu")).textContent).toContain("You");
  });

  it("still draws the frame when the inbox count or the essays fail to load", async () => {
    fake = fakeSupabase({
      workspaces: { data: { name: "My workspace" } },
      notes: { error: new Error("down") },
      pieces: { error: new Error("down") },
    });
    await renderContent();

    expect(screen.getByRole("button", { name: "My workspace, workspace menu" })).toBeTruthy();
    expect(document.querySelector('[data-slot="sidebar-menu-badge"]')).toBeNull();
    expect(screen.queryByRole("list", { name: "Atomic essays in progress" })).toBeNull();
  });

  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(FrameSidebar()).rejects.toThrow("redirect /sign-in");
    await expect(FrameCapture({})).rejects.toThrow("redirect /sign-in");
  });
});
