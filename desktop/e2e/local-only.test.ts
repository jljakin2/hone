// @vitest-environment node
import { describe, expect, it } from "vitest";

import { localSupabaseUrl } from "./local-only";

describe("the desktop test's Supabase", () => {
  it("may be the throwaway one on this machine", () => {
    expect(localSupabaseUrl("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(localSupabaseUrl("http://localhost:54321")).toBe("http://localhost:54321");
  });

  it("is never a hosted project, and never missing", () => {
    for (const url of [undefined, "", "https://abcdefghijklmnop.supabase.co", "http://127.0.0.1.example.com", "https://127.0.0.1:54321"]) {
      expect(() => localSupabaseUrl(url)).toThrow(/127\.0\.0\.1/);
    }
  });
});
