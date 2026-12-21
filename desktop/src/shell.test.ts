// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { appUrl, firstPage, iconFile, productionUrl, userDataFolder, whereTo, windowOptions } from "./shell";

describe("the address the window opens", () => {
  it("the packaged app loads the production site", () => {
    expect(productionUrl).toBe("https://hone-eta.vercel.app");
    expect(appUrl(true, {})).toBe(productionUrl);
    expect(appUrl(true, { HONE_DESKTOP_URL: "http://127.0.0.1:3101" })).toBe(productionUrl);
  });

  it("an unpackaged app loads production unless told to load a local server", () => {
    expect(appUrl(false, {})).toBe(productionUrl);
    expect(appUrl(false, { HONE_DESKTOP_URL: "http://127.0.0.1:3101" })).toBe("http://127.0.0.1:3101/");
    expect(appUrl(false, { HONE_DESKTOP_URL: "http://localhost:3101" })).toBe("http://localhost:3101/");
  });

  it("opens at sign-in, not the landing page the web shows a signed-out visitor at the home address", () => {
    expect(firstPage(productionUrl)).toBe("https://hone-eta.vercel.app/sign-in");
    expect(firstPage("http://127.0.0.1:3101/")).toBe("http://127.0.0.1:3101/sign-in");
  });

  it("an unpackaged app refuses any address but a local http server", () => {
    for (const address of ["https://example.com", "http://localhost.example.com", "file:///tmp/index.html", "not a url"]) {
      expect(() => appUrl(false, { HONE_DESKTOP_URL: address })).toThrow(/local/);
    }
  });

  it("only an unpackaged app takes a user-data folder from the environment", () => {
    expect(userDataFolder(false, { HONE_DESKTOP_USER_DATA: "/tmp/hone-test" })).toBe("/tmp/hone-test");
    expect(userDataFolder(false, {})).toBeUndefined();
    expect(userDataFolder(true, { HONE_DESKTOP_USER_DATA: "/tmp/hone-test" })).toBeUndefined();
  });
});

describe("where a link goes", () => {
  const app = "https://hone-eta.vercel.app";

  it("a link to the app's own pages stays in the window", () => {
    expect(whereTo(app, "https://hone-eta.vercel.app/notecards")).toBe("window");
    expect(whereTo(app, "https://hone-eta.vercel.app/sign-in?next=%2F")).toBe("window");
  });

  it("an outside http or https link goes to the system browser", () => {
    expect(whereTo(app, "https://example.com/an-article")).toBe("browser");
    expect(whereTo(app, "http://example.com")).toBe("browser");
  });

  it("an address that only starts with the app's is outside", () => {
    expect(whereTo(app, "https://hone-eta.vercel.app.example.com/")).toBe("browser");
    expect(whereTo(app, "http://hone-eta.vercel.app/")).toBe("browser");
  });

  it("a link of any other scheme goes nowhere", () => {
    for (const url of ["mailto:you@example.com", "file:///etc/passwd", "javascript:alert(1)", "smb://server/share", "not a url"]) {
      expect(whereTo(app, url)).toBe("nowhere");
    }
  });
});

describe("the window", () => {
  it("runs the web app with isolation and sandbox on, Node off and no preload script", () => {
    expect(windowOptions.webPreferences).toEqual({ contextIsolation: true, nodeIntegration: false, sandbox: true });
    expect(windowOptions.frame).toBeUndefined();
    expect(windowOptions.titleBarStyle).toBeUndefined();
  });
});

describe("the icon", () => {
  const buildFolder = path.join(__dirname, "..", "build");

  it("the window and the Dock use icon files that exist, and the Mac one sits on the Mac tile", () => {
    expect(iconFile("darwin")).toBe("icon.png");
    for (const platform of ["darwin", "win32", "linux"] as const) {
      expect(existsSync(path.join(buildFolder, iconFile(platform)))).toBe(true);
    }
    expect(iconFile("win32")).toBe(iconFile("linux"));
    expect(iconFile("win32")).not.toBe(iconFile("darwin"));
  });

  it("the builder takes its icons from those files and ships the one the window loads", () => {
    const config = readFileSync(path.join(__dirname, "..", "electron-builder.yml"), "utf8");
    for (const platform of ["darwin", "win32", "linux"] as const) expect(config).toContain(iconFile(platform));
    expect(config).toMatch(/buildResources:\s*desktop\/build/);
  });
});

describe("the shell", () => {
  it("has no auto-update, offline cache or file-system code", () => {
    const sources = readdirSync(__dirname)
      .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .map((name) => readFileSync(path.join(__dirname, name), "utf8"));
    expect(sources.length).toBeGreaterThan(0);
    const forbidden = [
      /\bautoUpdater\b/,
      /["']electron-updater["']/,
      /(from|require\()\s*["'](node:)?fs(\/promises)?["']/,
      /\bserviceWorker\s*\.\s*register\(/,
      /\bserviceWorkers\b/,
    ];
    for (const source of sources) {
      for (const pattern of forbidden) expect(source).not.toMatch(pattern);
    }
  });
});
