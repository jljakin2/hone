// @vitest-environment node
import { describe, expect, it } from "vitest";

import { contrast, luminance, over, textContrast, type Rgba } from "./contrast";

const black: Rgba = [0, 0, 0, 1];
const white: Rgba = [255, 255, 255, 1];

describe("contrast", () => {
  it("measures black on white as 21:1 and a colour on itself as 1:1", () => {
    expect(luminance(white)).toBeCloseTo(1);
    expect(luminance(black)).toBe(0);
    expect(contrast(black, white)).toBeCloseTo(21);
    expect(contrast(white, black)).toBeCloseTo(21);
    expect(contrast([118, 118, 118, 1], [118, 118, 118, 1])).toBe(1);
  });

  it("matches the WCAG figure for mid grey on white", () => {
    // #767676 is the lightest grey that passes AA on white.
    expect(contrast([118, 118, 118, 1], white)).toBeCloseTo(4.54, 2);
  });

  it("paints a see-through colour over what is under it", () => {
    expect(over([0, 0, 0, 0.5], white)).toEqual([127.5, 127.5, 127.5, 1]);
    expect(over([10, 20, 30, 1], white)).toEqual([10, 20, 30, 1]);
  });

  it("puts the backgrounds under the text, innermost on top, over a white canvas", () => {
    expect(textContrast(white, [black])).toBeCloseTo(21);
    // A see-through dark card on an opaque black page is still black.
    expect(textContrast(white, [[0, 0, 0, 0.5], black])).toBeCloseTo(21);
    // With nothing behind it, text sits on the white canvas.
    expect(textContrast(black, [])).toBeCloseTo(21);
    // Half-transparent white text on black is mid grey on black.
    expect(textContrast([255, 255, 255, 0.5], [black])).toBeCloseTo(contrast([127.5, 127.5, 127.5, 1], black));
  });
});
