// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { contrast, type Rgba } from "../../e2e/support/contrast";

// The amber is Hone's one accent: a fill behind text, only where Hone speaks and
// in the logo (docs/brand.md). These hold the token pair to what the brand says.

const css = readFileSync(join(__dirname, "globals.css"), "utf8");

function block(selector: ":root" | ".dark"): string {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
}

type Oklch = { l: number; c: number; h: number };

function token(selector: ":root" | ".dark", name: string): Oklch {
  const match = block(selector).match(new RegExp(`--${name}: oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`));
  if (!match) throw new Error(`--${name} in ${selector} is not an opaque oklch() colour`);
  const [, l, c, h] = match.map(Number);
  return { l, c, h };
}

/** OKLCH to sRGB, 0 to 255, by Björn Ottosson's published matrices. */
function srgb({ l, c, h }: Oklch): Rgba {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const [r, g, bl] = linear.map((v) => {
    const clamped = Math.min(1, Math.max(0, v));
    const encoded = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return encoded * 255;
  });
  return [r, g, bl, 1];
}

function hueApart(one: number, other: number): number {
  const apart = Math.abs(one - other) % 360;
  return apart > 180 ? 360 - apart : apart;
}

describe("Hone's amber", () => {
  it("leaves highlighted text in the theme's own text colour", () => {
    // A highlight goes behind words and never changes their colour. In the
    // dark that is the soft white of all the app's text; in the light it is the
    // brand's ink, a shade off the page's text that no eye tells apart.
    expect(token(".dark", "hone-foreground")).toEqual(token(".dark", "foreground"));
    for (const theme of [":root", ".dark"] as const) {
      const highlighted = token(theme, "hone-foreground");
      const text = token(theme, "foreground");
      expect(highlighted.c, theme).toBe(text.c);
      expect(Math.abs(highlighted.l - text.l), theme).toBeLessThanOrEqual(0.05);
    }
  });

  it("keeps the text on the amber above WCAG AA in both themes", () => {
    for (const theme of [":root", ".dark"] as const) {
      const ratio = contrast(srgb(token(theme, "hone-foreground")), srgb(token(theme, "hone")));
      expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("sits behind the light text in the dark as a deeper amber, not brown or mud", () => {
    const light = token(":root", "hone");
    const dark = token(".dark", "hone");
    // Deeper than the text on it, so the text stays light.
    expect(dark.l).toBeLessThan(token(".dark", "foreground").l - 0.3);
    // Within 15° of hue reads as the same colour.
    expect(hueApart(dark.h, light.h)).toBeLessThanOrEqual(15);
    // A dimmed amber at chroma 0.078 (#765e28) read as mud below 24px.
    expect(dark.c).toBeGreaterThanOrEqual(0.1);
  });

  it("reads apart from the destructive red, by hue as well as lightness", () => {
    for (const theme of [":root", ".dark"] as const) {
      // Within 15° of hue reads as the same colour.
      expect(hueApart(token(theme, "hone").h, token(theme, "destructive").h), theme).toBeGreaterThan(30);
    }
  });
});
