import { describe, expect, it } from "vitest";

import { imageExtension, imageLimits, imagePath, isImagePathOf, isImageType, shrinkTo } from "./images";

describe("isImageType", () => {
  it("takes the kinds of image a browser shows", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]) {
      expect(isImageType(type)).toBe(true);
    }
  });

  it("refuses anything else", () => {
    for (const type of ["image/svg+xml", "image/heic", "text/html", ""]) expect(isImageType(type)).toBe(false);
  });
});

describe("imagePath", () => {
  it("files an image under its workspace and note", () => {
    expect(imagePath("w1", "n1", "f1", "image/webp")).toBe("w1/n1/f1.webp");
    expect(imageExtension("image/jpeg")).toBe("jpg");
  });

  it("knows a path that belongs to a note", () => {
    expect(isImagePathOf("w1/n1/f1.png", "w1", "n1")).toBe(true);
    expect(isImagePathOf("w2/n1/f1.png", "w1", "n1")).toBe(false);
    expect(isImagePathOf("w1/n1/../n2/f1.png", "w1", "n1")).toBe(false);
    expect(isImagePathOf("w1/n1/sub/f1.png", "w1", "n1")).toBe(false);
  });
});

describe("shrinkTo", () => {
  it("leaves a small image alone", () => {
    expect(shrinkTo(800, 600, 500_000)).toBeNull();
  });

  it("brings the long edge of a wide image down to the limit, keeping its shape", () => {
    expect(shrinkTo(4032, 3024, 500_000)).toEqual({ width: imageLimits.edge, height: 1536 });
    expect(shrinkTo(3024, 4032, 500_000)).toEqual({ width: 1536, height: imageLimits.edge });
  });

  it("re-encodes a heavy image even when it is not wide", () => {
    expect(shrinkTo(1600, 1200, imageLimits.shrinkOver + 1)).toEqual({ width: 1600, height: 1200 });
  });
});
