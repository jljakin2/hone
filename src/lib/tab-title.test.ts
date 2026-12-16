import { describe, expect, it } from "vitest";

import { tabTitle } from "./tab-title";

describe("tabTitle", () => {
  it("names the thing, then where it sits, then Hone", () => {
    expect(tabTitle("Think on paper first", "Write")).toBe("Think on paper first · Write · Hone");
    expect(tabTitle("Paper beats screens")).toBe("Paper beats screens · Hone");
  });

  it("cuts a long name at a word, with an ellipsis", () => {
    const title = tabTitle("A claim that runs on and on, well past what a browser tab could ever show of it", "Ideas");
    expect(title).toBe("A claim that runs on and on, well past what a… · Ideas · Hone");
  });

  it("cuts a long name with no spaces where it must", () => {
    expect(tabTitle("x".repeat(60))).toBe(`${"x".repeat(47)}… · Hone`);
  });
});
