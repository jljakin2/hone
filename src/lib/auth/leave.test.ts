import { afterEach, describe, expect, it, vi } from "vitest";

const callOffSending = vi.fn(async () => {});
vi.mock("@/components/inbox/upload", () => ({ callOffSending: () => callOffSending() }));
const clearKept = vi.fn();
vi.mock("@/components/inbox/capture-store", () => ({ clearKept: () => clearKept() }));

const { leave } = await import("./leave");

afterEach(() => vi.unstubAllGlobals());

describe("leave", () => {
  it("calls off what is on its way while still signed in, forgets what is kept, signs out, then opens sign-in afresh", async () => {
    const order: string[] = [];
    callOffSending.mockImplementation(async () => void order.push("call off"));
    clearKept.mockImplementation(() => void order.push("forget"));
    const fetch = vi.fn(async () => {
      order.push("sign out");
      return new Response(null, { status: 204 });
    });
    const assign = vi.fn((path: string) => void order.push(`open ${path}`));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("location", { assign });

    await leave();
    expect(fetch).toHaveBeenCalledWith("/sign-out", { method: "POST" });
    expect(order).toEqual(["call off", "forget", "sign out", "open /sign-in"]);
  });
});
