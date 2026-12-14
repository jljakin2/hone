import { beforeEach, describe, expect, it, vi } from "vitest";

const cookieStore = { getAll: vi.fn(() => [{ name: "a", value: "1" }]), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("next/cache", () => ({ io: async () => {} }));

type CookieOptions = {
  getAll: () => unknown;
  setAll: (cookies: { name: string; value: string; options: object }[]) => void;
};
let cookieOptions: CookieOptions | undefined;
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: CookieOptions }) => {
    cookieOptions = options.cookies;
    return {};
  },
}));

const { createClient } = await import("./server");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable");
  cookieStore.set.mockReset();
});

describe("createClient", () => {
  it("reads and writes the session through the request's cookies", async () => {
    await createClient();

    expect(cookieOptions?.getAll()).toEqual([{ name: "a", value: "1" }]);
    cookieOptions?.setAll([{ name: "b", value: "2", options: { path: "/" } }]);
    expect(cookieStore.set).toHaveBeenCalledWith("b", "2", { path: "/" });
  });

  it("ignores the cookie write a Server Component cannot make", async () => {
    cookieStore.set.mockImplementation(() => {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler");
    });
    await createClient();

    expect(() => cookieOptions?.setAll([{ name: "b", value: "2", options: {} }])).not.toThrow();
  });
});
