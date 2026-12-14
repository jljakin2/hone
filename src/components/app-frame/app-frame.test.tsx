import { cleanup, render, screen } from "@testing-library/react";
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
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("@/app/auth/actions", () => ({ signOut: vi.fn() }));

const { AppFrame, FrameContent } = await import("./app-frame");
const { SidebarProvider } = await import("@/components/ui/sidebar");
const { FrameSkeleton } = await import("./frame-skeleton");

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
  it("puts the page beside an open sidebar with the workspace and the member", async () => {
    fake = fakeSupabase({ workspaces: { data: { name: "My workspace" } } });
    await renderContent();

    expect(sidebarState()).toBe("expanded");
    expect(screen.getByRole("main").textContent).toContain("Notecards");
    expect(screen.getByText("My workspace")).toBeTruthy();
    expect(screen.getByText("you@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Toggle sidebar" })).toBeTruthy();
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
    fake = fakeSupabase({ workspaces: { data: null } }, { sub: "user-1" });
    await renderContent(false);

    expect(sidebarState()).toBe("collapsed");
    expect(screen.getByText("Workspace")).toBeTruthy();
    expect(screen.getByText("You")).toBeTruthy();
  });

  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(FrameContent({ children: null })).rejects.toThrow("redirect /sign-in");
  });
});
