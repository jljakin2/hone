import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
const verifyOtp = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession, verifyOtp } }),
}));

const { GET } = await import("./route");

const get = (query: string) =>
  GET(new NextRequest(new URL(`/auth/confirm${query}`, "https://preview.hone.test")));

beforeEach(() => {
  exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
  verifyOtp.mockReset().mockResolvedValue({ error: null });
});

describe("the email confirmation link", () => {
  it("signs the person in from a code and opens their workspace on the same deploy", async () => {
    const response = await get("?code=abc");

    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(response.headers.get("location")).toBe("https://preview.hone.test/");
  });

  it("signs the person in from a token hash", async () => {
    const response = await get("?token_hash=hash&type=email");

    expect(verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "hash" });
    expect(response.headers.get("location")).toBe("https://preview.hone.test/");
  });

  it("sends the person to sign-in with a note when the link fails", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: new Error("expired") });

    const response = await get("?code=old");

    expect(response.headers.get("location")).toBe(
      "https://preview.hone.test/sign-in?confirm=failed",
    );
  });

  it("sends the person to sign-in when the link has nothing in it", async () => {
    const response = await get("");

    expect(response.headers.get("location")).toBe(
      "https://preview.hone.test/sign-in?confirm=failed",
    );
  });
});
