import { describe, expect, it } from "vitest";

import { claimMax, ideaMax, parseClaim, parseIdea } from "./piece-input";

describe("parseClaim", () => {
  it("keeps the claim on one line, trimmed", () => {
    expect(parseClaim("  Writing is\r\n thinking  ")).toBe("Writing is thinking");
  });

  it("allows an empty claim", () => {
    expect(parseClaim("   ")).toBe("");
  });

  it("refuses what is not text or is too long", () => {
    expect(parseClaim(null)).toBeNull();
    expect(parseClaim("a".repeat(claimMax + 1))).toBeNull();
    expect(parseClaim("a".repeat(claimMax))).toHaveLength(claimMax);
  });
});

describe("parseIdea", () => {
  it("keeps an idea on one line, trimmed", () => {
    expect(parseIdea(" Paper\nfirst ")).toBe("Paper first");
  });

  it("refuses an empty, missing or too long idea", () => {
    expect(parseIdea(" ")).toBeNull();
    expect(parseIdea(undefined)).toBeNull();
    expect(parseIdea("a".repeat(ideaMax + 1))).toBeNull();
  });
});
