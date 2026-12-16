import { describe, expect, it } from "vitest";

import { stepHref, stepOf } from "./step";

describe("stepOf", () => {
  it("is the furthest step the piece has anything in", () => {
    expect(stepOf({ noteCount: 0, cardCount: 0, paragraphCount: 0 })).toBe("Ideas");
    expect(stepOf({ noteCount: 2, cardCount: 0, paragraphCount: 0 })).toBe("Gather");
    expect(stepOf({ noteCount: 2, cardCount: 3, paragraphCount: 0 })).toBe("Arrange");
    expect(stepOf({ noteCount: 2, cardCount: 3, paragraphCount: 1 })).toBe("Write");
    // Ideas can go straight to the board, with nothing gathered.
    expect(stepOf({ noteCount: 0, cardCount: 1, paragraphCount: 0 })).toBe("Arrange");
  });
});

describe("stepHref", () => {
  it("is where that step lives under the piece", () => {
    expect(stepHref("p1", "Ideas")).toBe("/pieces/p1");
    expect(stepHref("p1", "Gather")).toBe("/pieces/p1/gather");
    expect(stepHref("p1", "Arrange")).toBe("/pieces/p1/arrange");
    expect(stepHref("p1", "Write")).toBe("/pieces/p1/write");
  });
});
