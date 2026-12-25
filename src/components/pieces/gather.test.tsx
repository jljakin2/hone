import { describe, expect, it } from "vitest";

import { gatherHref, noteFromPiece } from "./gathered-notes";

describe("gatherHref and noteFromPiece", () => {
  it("put each ticked tag in the address, and the way back in a note's", () => {
    expect(gatherHref("p1", [])).toBe("/pieces/p1/gather");
    expect(gatherHref("p1", ["t1", "t2"])).toBe("/pieces/p1/gather?tag=t1&tag=t2");
    expect(noteFromPiece("n1", "p1")).toBe("/notes/n1?piece=p1");
    expect(noteFromPiece("n1", "p1", ["t1"])).toBe("/notes/n1?piece=p1&step=gather&tag=t1");
  });
});
