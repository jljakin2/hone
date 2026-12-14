import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
const single = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims },
    from: () => ({ select: () => ({ single }) }),
  }),
}));

const redirect = vi.fn((path: string) => {
  throw new Error(`redirect ${path}`);
});
vi.mock("next/navigation", () => ({ redirect: (path: string) => redirect(path) }));

const { Workspace } = await import("./workspace");

beforeEach(() => {
  getClaims.mockReset();
  single.mockReset();
  redirect.mockClear();
});
afterEach(cleanup);

describe("Workspace", () => {
  it("shows the workspace name and the person as its only member", async () => {
    getClaims.mockResolvedValue({
      data: { claims: { sub: "user-1", email: "you@example.com" } },
    });
    single.mockResolvedValue({
      data: { name: "My workspace", workspace_members: [{ user_id: "user-1" }] },
    });

    render(await Workspace());

    expect(screen.getByRole("heading", { level: 1, name: "My workspace" })).toBeTruthy();
    const members = within(screen.getByRole("list", { name: "Members" })).getAllByRole(
      "listitem",
    );
    expect(members).toHaveLength(1);
    expect(members[0].textContent).toContain("you@example.com");
    expect(members[0].textContent).toContain("Owner");
  });

  it("says so when the workspace cannot be read", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } } });
    single.mockResolvedValue({ data: null });

    render(await Workspace());

    expect(screen.getByRole("heading", { level: 1, name: "No workspace yet" })).toBeTruthy();
  });

  it("sends a signed-out visitor to sign-in", async () => {
    getClaims.mockResolvedValue({ data: null });

    await expect(Workspace()).rejects.toThrow("redirect /sign-in");
  });
});
