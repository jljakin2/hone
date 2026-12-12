// @vitest-environment node
import { describe, expect, it } from "vitest";

import nextConfig from "../next.config";

describe("next config", () => {
  // With either switch on, `next dev` rewrites AGENTS.md, which only the owner may change.
  it("stops Next.js writing into AGENTS.md", () => {
    expect(nextConfig.agentRules).toBe(false);
    expect(nextConfig.experimental?.agentUpgrade).toBe(false);
  });
});
