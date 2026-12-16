import { describe, expect, it } from "vitest";

import { urlsIn } from "./preview-text";

describe("urlsIn", () => {
  it("finds each web address once, in order, without the punctuation after it", () => {
    expect(
      urlsIn("Read https://example.com/a, then (https://example.org/b). Again: https://example.com/a!"),
    ).toEqual(["https://example.com/a", "https://example.org/b"]);
  });

  it("keeps brackets that belong to the address", () => {
    expect(urlsIn("See https://en.wikipedia.org/wiki/Foo_(bar) now")).toEqual([
      "https://en.wikipedia.org/wiki/Foo_(bar)",
    ]);
  });

  it("ignores addresses that are not on the web", () => {
    expect(urlsIn("ftp://example.com and mailto:you@example.com and javascript:alert(1)")).toEqual([]);
  });
});
