import { describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut } }) }));

const { POST } = await import("./route");

describe("signing out", () => {
  it("ends the session and answers with nothing to show", async () => {
    const response = await POST();
    expect(signOut).toHaveBeenCalled();
    expect(response.status).toBe(204);
  });
});
