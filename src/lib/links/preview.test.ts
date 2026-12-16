import { describe, expect, it, vi } from "vitest";

import {
  checkUrl,
  guardLookup,
  isPublicAddress,
  parsePreview,
  readPreview,
  userAgent,
  type Fetched,
} from "./preview";

describe("checkUrl", () => {
  it("takes a plain web address", () => {
    expect(checkUrl("https://example.com/page?q=1")?.href).toBe("https://example.com/page?q=1");
    expect(checkUrl("http://example.com:80/")?.href).toBe("http://example.com/");
  });

  it.each([
    "file:///etc/passwd",
    "ftp://example.com",
    "https://someone@example.com",
    "https://example.com:8080/",
    "http://localhost/",
    "http://printer.local/",
    "http://db.internal/",
    "http://app.localhost/",
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data",
    "not a url",
    `https://example.com/${"a".repeat(2000)}`,
  ])("refuses %s", (raw) => {
    expect(checkUrl(raw)).toBeNull();
  });
});

describe("isPublicAddress", () => {
  it.each(["93.184.215.14", "1.1.1.1", "2606:4700:4700::1111", "::ffff:93.184.215.14"])("lets %s through", (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "64:ff9b::a00:1",
    "2002:a00:1::",
    "not an address",
  ])("refuses %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe("guardLookup", () => {
  it("connects when every address the name resolves to is public", async () => {
    const resolve = vi.fn().mockResolvedValue([{ address: "93.184.215.14", family: 4 }]);
    const callback = vi.fn();
    guardLookup(resolve)("example.com", {}, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalled());
    expect(callback).toHaveBeenCalledWith(null, "93.184.215.14", 4);
  });

  it("refuses a name that resolves to a private address, even beside a public one", async () => {
    const resolve = vi.fn().mockResolvedValue([
      { address: "93.184.215.14", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    const callback = vi.fn();
    guardLookup(resolve)("rebind.example", {}, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalled());
    expect(callback.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it("answers with every address when asked for all of them", async () => {
    const resolve = vi.fn().mockResolvedValue([{ address: "2606:4700:4700::1111", family: 6 }]);
    const callback = vi.fn();
    guardLookup(resolve)("example.com", { all: true }, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalled());
    expect(callback).toHaveBeenCalledWith(null, [{ address: "2606:4700:4700::1111", family: 6 }]);
  });

  it("passes on a failed lookup", async () => {
    const resolve = vi.fn().mockRejectedValue(new Error("ENOTFOUND"));
    const callback = vi.fn();
    guardLookup(resolve)("nowhere.example", {}, callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalled());
    expect(callback.mock.calls[0][0]).toBeInstanceOf(Error);
  });
});

describe("parsePreview", () => {
  const url = new URL("https://www.example.com/article");

  it("reads the page's own title and site name", () => {
    const html = `<head>
      <meta property="og:site_name" content="The Example">
      <meta content="Why paper wins &amp; screens don&#39;t" property="og:title">
      <title>Ignored</title></head>`;
    expect(parsePreview(html, url)).toEqual({ title: "Why paper wins & screens don't", siteName: "The Example" });
  });

  it("falls back to the title element and the host name", () => {
    expect(parsePreview("<title>\n  A   quiet page &#x2014; notes\n</title>", url)).toEqual({
      title: "A quiet page — notes",
      siteName: "example.com",
    });
  });

  it("has no title when the page gives none", () => {
    expect(parsePreview("<p>hello</p>", url)).toEqual({ title: null, siteName: "example.com" });
  });

  it("cuts a very long title", () => {
    const long = "word ".repeat(200);
    expect(parsePreview(`<title>${long}</title>`, url).title?.length).toBeLessThanOrEqual(300);
  });
});

function page(body: string, contentType = "text/html; charset=utf-8"): Fetched {
  return { status: 200, contentType, location: null, body: async () => body };
}

describe("readPreview", () => {
  it("reads a page's title and site name", async () => {
    const fetchOnce = vi.fn().mockResolvedValue(page("<title>Hello</title>"));
    expect(await readPreview("https://example.com/", fetchOnce)).toEqual({
      title: "Hello",
      siteName: "example.com",
    });
  });

  it("refuses an address before fetching anything", async () => {
    const fetchOnce = vi.fn();
    expect(await readPreview("http://127.0.0.1/admin", fetchOnce)).toBeNull();
    expect(fetchOnce).not.toHaveBeenCalled();
  });

  it("follows a redirect, checking where it goes", async () => {
    const fetchOnce = vi
      .fn()
      .mockResolvedValueOnce({ status: 301, contentType: null, location: "/moved", body: async () => "" })
      .mockResolvedValueOnce(page("<title>Moved</title>"));
    expect(await readPreview("https://example.com/old", fetchOnce)).toEqual({
      title: "Moved",
      siteName: "example.com",
    });
    expect(fetchOnce.mock.calls[1][0].href).toBe("https://example.com/moved");
  });

  it("will not be redirected to a private address", async () => {
    const fetchOnce = vi
      .fn()
      .mockResolvedValue({ status: 302, contentType: null, location: "http://169.254.169.254/", body: async () => "" });
    expect(await readPreview("https://example.com/", fetchOnce)).toBeNull();
    expect(fetchOnce).toHaveBeenCalledTimes(1);
  });

  it("gives up after three redirects", async () => {
    const fetchOnce = vi
      .fn()
      .mockResolvedValue({ status: 302, contentType: null, location: "https://example.com/again", body: async () => "" });
    expect(await readPreview("https://example.com/", fetchOnce)).toBeNull();
    expect(fetchOnce).toHaveBeenCalledTimes(4);
  });

  it("reads nothing from a page that is not HTML", async () => {
    const body = vi.fn();
    const fetchOnce = vi.fn().mockResolvedValue({ status: 200, contentType: "application/pdf", location: null, body });
    expect(await readPreview("https://example.com/file.pdf", fetchOnce)).toBeNull();
    expect(body).not.toHaveBeenCalled();
  });

  it("gives nothing for an error page or a failed fetch", async () => {
    expect(await readPreview("https://example.com/", vi.fn().mockResolvedValue({ ...page(""), status: 404 }))).toBeNull();
    expect(await readPreview("https://example.com/", vi.fn().mockRejectedValue(new Error("timeout")))).toBeNull();
  });
});

describe("userAgent", () => {
  it("names the product, its version and where to read about it, and no person", () => {
    expect(userAgent).toMatch(/^Hone\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/jljakin2\/hone; link previews\)$/);
    expect(userAgent).not.toMatch(/@/);
  });
});
