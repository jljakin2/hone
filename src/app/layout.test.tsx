import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// next/font only works inside the Next.js compiler.
vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "font-sans-variable" }),
  Geist_Mono: () => ({ variable: "font-mono-variable" }),
  EB_Garamond: () => ({ variable: "font-brand-variable" }),
}));

import RootLayout, { metadata } from "./layout";

describe("root layout", () => {
  it("renders its children in an English document", () => {
    const html = renderToStaticMarkup(
      <RootLayout params={Promise.resolve({})}>
        <p>child</p>
      </RootLayout>,
    );

    expect(html).toContain('<html lang="en"');
    expect(html).toContain("<p>child</p>");
  });

  it("sets the theme from the head, before anything is painted", () => {
    const html = renderToStaticMarkup(
      <RootLayout params={Promise.resolve({})}>
        <p>child</p>
      </RootLayout>,
    );
    const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
    expect(head).toContain('localStorage.getItem("theme")');
  });

  it("names the app Hone in the browser tab", () => {
    expect(metadata.title).toBe("Hone");
  });
});
