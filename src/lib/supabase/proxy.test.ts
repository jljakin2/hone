import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
let setAllFromClient: ((cookies: unknown[], headers: Record<string, string>) => void) | undefined;

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: { cookies: { setAll: typeof setAllFromClient; getAll: () => unknown } },
  ) => {
    setAllFromClient = options.cookies.setAll;
    options.cookies.getAll();
    return { auth: { getClaims } };
  },
}));

const { isPublicPath, updateSession } = await import("./proxy");

function request(path: string) {
  return new NextRequest(new URL(path, "https://hone.test"));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable");
  getClaims.mockReset();
  setAllFromClient = undefined;
});

describe("isPublicPath", () => {
  it("lets the sign-in pages and the confirm link through", () => {
    expect(isPublicPath("/sign-in")).toBe(true);
    expect(isPublicPath("/sign-up")).toBe(true);
    expect(isPublicPath("/auth/confirm")).toBe(true);
  });

  it("treats every other page as an app page", () => {
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/shell/a")).toBe(false);
    expect(isPublicPath("/sign-in-elsewhere")).toBe(false);
    expect(isPublicPath("/auth/anything-else")).toBe(false);
  });
});

describe("updateSession", () => {
  it("sends a signed-out visitor on an app page to sign-in", async () => {
    getClaims.mockResolvedValue({ data: null });

    const response = await updateSession(request("/shell/a?x=1"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://hone.test/sign-in");
  });

  it("lets a signed-out visitor open sign-in", async () => {
    getClaims.mockResolvedValue({ data: null });

    const response = await updateSession(request("/sign-in"));

    expect(response.headers.get("location")).toBeNull();
  });

  it("sends a signed-in person away from sign-in to their workspace", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user" } } });

    const response = await updateSession(request("/sign-up"));

    expect(response.headers.get("location")).toBe("https://hone.test/");
  });

  it("lets a signed-in person open an app page", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user" } } });

    const response = await updateSession(request("/"));

    expect(response.headers.get("location")).toBeNull();
  });

  it("keeps refreshed cookies and cache headers, including on a redirect", async () => {
    getClaims.mockImplementation(async () => {
      setAllFromClient?.(
        [{ name: "sb-session", value: "fresh", options: { path: "/" } }],
        { "Cache-Control": "private, no-store" },
      );
      return { data: null };
    });

    const response = await updateSession(request("/"));

    expect(response.cookies.get("sb-session")?.value).toBe("fresh");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
