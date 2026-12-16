import { describe, expect, it } from "vitest";

import { isKind, kindLabels, kinds } from "./kinds";
import { isUuid, param, parseTagName } from "./note-input";

describe("kinds", () => {
  it("are the five from the product notes, each with a label", () => {
    expect(kinds).toEqual(["idea", "question", "quote", "story", "experiment"]);
    expect(kinds.map((kind) => kindLabels[kind])).toEqual(["Idea", "Question", "Quote", "Story", "Experiment"]);
  });

  it("knows a kind from anything else", () => {
    expect(isKind("quote")).toBe(true);
    expect(isKind("Quote")).toBe(false);
    expect(isKind(undefined)).toBe(false);
  });
});

describe("parseTagName", () => {
  it("trims and folds spaces", () => {
    expect(parseTagName("  deep   work ")).toBe("deep work");
  });

  it("refuses empty, over-long and non-text names", () => {
    expect(parseTagName("  ")).toBeNull();
    expect(parseTagName("t".repeat(61))).toBeNull();
    expect(parseTagName(3)).toBeNull();
  });
});

describe("param and isUuid", () => {
  it("reads one trimmed value from the URL", () => {
    expect(param(" notebook ")).toBe("notebook");
    expect(param(["first", "second"])).toBe("first");
    expect(param("  ")).toBeUndefined();
    expect(param(undefined)).toBeUndefined();
  });

  it("knows a uuid", () => {
    expect(isUuid("4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});
