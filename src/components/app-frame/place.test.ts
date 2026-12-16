import { describe, expect, it } from "vitest";

import { placeOf } from "./place";

describe("placeOf", () => {
  it("knows the place from the address", () => {
    expect(placeOf("/", null)).toBe("home");
    expect(placeOf("/inbox", null)).toBe("inbox");
    expect(placeOf("/notecards", null)).toBe("notecards");
    expect(placeOf("/notes/new", null)).toBe("notecards");
    expect(placeOf("/essays", null)).toBe("essays");
    expect(placeOf("/pieces/new", null)).toBe("essays");
    expect(placeOf("/pieces/p1/write", null)).toBe("essays");
    expect(placeOf("/import", null)).toBe("workspace");
    expect(placeOf("/export", null)).toBe("workspace");
    expect(placeOf("/notes/n1", null)).toBeNull();
  });

  it("takes the place a page names for itself first", () => {
    expect(placeOf("/notes/n1", "inbox")).toBe("inbox");
  });
});
