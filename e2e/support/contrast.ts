import type { Locator } from "@playwright/test";

/** A colour as the page paints it: red, green and blue from 0 to 255, alpha from 0 to 1. */
export type Rgba = [number, number, number, number];

/** Paints `top` over an opaque `bottom`, as the browser does. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const [r, g, b, a] = top;
  return [r * a + bottom[0] * (1 - a), g * a + bottom[1] * (1 - a), b * a + bottom[2] * (1 - a), 1];
}

/** WCAG relative luminance of an opaque colour. */
export function luminance([r, g, b]: Rgba): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two opaque colours, from 1 to 21. */
export function contrast(one: Rgba, other: Rgba): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/**
 * The contrast of text against what is behind it: its backgrounds, innermost
 * first, painted over the page's white canvas, then the text over them.
 */
export function textContrast(text: Rgba, backgrounds: Rgba[]): number {
  const behind = [...backgrounds].reverse().reduce<Rgba>((under, layer) => over(layer, under), [255, 255, 255, 1]);
  return contrast(over(text, behind), behind);
}

export type ReadingStyle = {
  text: Rgba;
  backgrounds: Rgba[];
  fontSize: number;
  lineHeight: number;
  /** About how many characters of English fit on one line. */
  charsPerLine: number;
};

/**
 * Reads what decides how an element's text reads: its colour and the
 * backgrounds behind it, resolved to sRGB by painting them on a canvas, its
 * type size and leading, and its measure in average characters.
 */
export function readingStyle(element: Locator): Promise<ReadingStyle> {
  return element.evaluate((el) => {
    if (!el.isConnected) throw new Error("The element left the page while it was being read.");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const rgba = (css: string): [number, number, number, number] => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const style = getComputedStyle(el);
    const backgrounds: [number, number, number, number][] = [];
    for (let at: Element | null = el; at; at = at.parentElement) {
      const background = rgba(getComputedStyle(at).backgroundColor);
      if (background[3] > 0) backgrounds.push(background);
      if (background[3] === 1) break;
    }
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const sample = "The quick brown fox jumps over the lazy dog, and then it rests a while. ";
    const average = context.measureText(sample).width / sample.length;
    const width = el.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    const fontSize = parseFloat(style.fontSize);
    return {
      text: rgba(style.color),
      backgrounds,
      fontSize,
      lineHeight: parseFloat(style.lineHeight) / fontSize,
      charsPerLine: Math.round(width / average),
    };
  });
}
