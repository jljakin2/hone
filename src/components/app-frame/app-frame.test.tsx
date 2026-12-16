import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { isValidElement, Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "@/test/match-media";
import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));

let sidebarCookie: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "sidebar_state" && sidebarCookie ? { value: sidebarCookie } : undefined),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/notecards",
  useRouter: () => ({ push: vi.fn() }),
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { AppFrame, FrameContent } = await import("./app-frame");
const { SidebarProvider } = await import("@/components/ui/sidebar");
const { FrameSkeleton } = await import("./frame-skeleton");
const { keep, keptCaptures } = await import("@/components/inbox/capture-store");

async function renderContent(defaultOpen = true) {
  const content = await FrameContent({ children: <h1>Notecards</h1> });
  render(<SidebarProvider defaultOpen={defaultOpen}>{content}</SidebarProvider>);
}

beforeEach(() => {
  stubMatchMedia(false);
  sidebarCookie = undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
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
    expect(screen.getByRole("button", { name: "Toggle sidebar" })).toBeTruthy();
  });

  it("keeps unsaved words in this browser as the signed-in writer's, in their workspace", async () => {
    localStorage.clear();
    fake = fakeSupabase({ workspaces: { data: { id: "w1", name: "My workspace" } }, notes: { data: null, count: 0 }, pieces: { data: [] } });
    await renderContent();
    keep("c1", "Half a thought", "2026-12-16T00:00:00Z");
    expect(Object.keys(localStorage)).toEqual(["hone:capture:user-1:w1:c1"]);
    expect(keptCaptures()).toHaveLength(1);
    cleanup();
    expect(keptCaptures()).toEqual([]);
    localStorage.clear();
  });

  it("opens the sidebar as the writer left it, and holds its shape while the rest loads", async () => {
    const open = await AppFrame({ children: null });
    sidebarCookie = "false";
    const closed = await AppFrame({ children: null });

    expect(open.props.defaultOpen).toBe(true);
    expect(closed.props.defaultOpen).toBe(false);
    const inner = closed.props.children;
    expect(isValidElement(inner) && inner.type).toBe(Suspense);
    expect((inner.props as { fallback: React.ReactElement }).fallback.type).toBe(FrameSkeleton);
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
    expect(screen.queryByRole("list", { name: "Essays in progress" })).toBeNull();
  });

  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(FrameContent({ children: null })).rejects.toThrow("redirect /sign-in");
  });
});
