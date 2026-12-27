// @vitest-environment node
import { describe, expect, it } from "vitest";

import { type AskedCase, median, score, summarize } from "./grade";

const asked = (expect: string[] | null, picks: string[] | null, ms = 1000, more: Partial<AskedCase> = {}): AskedCase => ({
  note: "open",
  expect,
  picks,
  outcome: picks ? "answered" : "failed",
  ms,
  ...more,
});

describe("summarize", () => {
  it("counts a partner in the first three apart from one found further down", () => {
    const summary = summarize([asked(["b"], ["x", "y", "b"]), asked(["b"], ["x", "y", "z", "b"]), asked(["b"], ["x"]), asked(["b"], [])]);
    expect(summary).toMatchObject({ partners: 4, inTopThree: 1, found: 2, perNote: 2 });
  });

  it("counts the notes that should get nothing, and leaves unjudged notes out of both", () => {
    const summary = summarize([asked([], []), asked([], ["x"]), asked(null, ["x", "y"])]);
    expect(summary).toMatchObject({ partners: 0, shouldGetNothing: 2, gotNothing: 1, perNote: 1 });
  });

  it("keeps a failed ask out of the scores but in the seconds", () => {
    const summary = summarize([asked(["b"], ["b"], 2000), asked(["b"], null, 18000), asked([], null, 4000)]);
    expect(summary).toMatchObject({ cases: 3, failed: 2, partners: 1, inTopThree: 1, shouldGetNothing: 0, medianSeconds: 4, worstSeconds: 18 });
  });

  it("adds tokens and cost only when an ask reported them", () => {
    expect(summarize([asked([], [])])).toMatchObject({ inputTokens: null, outputTokens: null, cost: null });
    const summary = summarize([asked([], [], 1, { input: 10, output: 2, cost: 0.5 }), asked([], [], 1, { input: 5, cacheRead: 4, output: 1 })]);
    expect(summary).toMatchObject({ inputTokens: 15, cachedTokens: 4, outputTokens: 3, cost: 0.5 });
  });
});

describe("median", () => {
  it("is the middle, or halfway between the two middles", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe("score", () => {
  it("counts labels overall, in the first three, and by tag", () => {
    const counted = score([
      [
        { rank: 1, label: "right" },
        { rank: 2, label: "wrong", tag: "same topic only" },
        { rank: 4, label: "loose", tag: " same topic only " },
      ],
      [
        { rank: 1, label: "wrong", tag: "same author" },
        { rank: 2, label: "wrong", tag: "" },
        { rank: 3, label: null },
      ],
      [],
    ]);
    expect(counted).toEqual({
      notes: 3,
      suggestions: 6,
      unjudged: 1,
      all: { right: 1, loose: 1, wrong: 3 },
      topThree: { right: 1, loose: 0, wrong: 3 },
      notesAllWrong: 1,
      notesWithRight: 1,
      tags: [
        ["same topic only", { right: 0, loose: 1, wrong: 1 }],
        ["same author", { right: 0, loose: 0, wrong: 1 }],
      ],
    });
  });
});
