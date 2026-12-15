import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "@/test/match-media";

import { themeScript, themeStorageKey } from "./theme";

const root = document.documentElement;

function run() {
  new Function(themeScript)();
  return { dark: root.classList.contains("dark"), light: root.classList.contains("light"), scheme: root.style.colorScheme };
}

beforeEach(() => {
  localStorage.clear();
  root.className = "";
  root.style.colorScheme = "";
});
afterEach(() => vi.unstubAllGlobals());

describe("theme script", () => {
  it("applies a stored Dark or Light whatever the device says", () => {
    stubMatchMedia(false);
    localStorage.setItem(themeStorageKey, "dark");
    expect(run()).toEqual({ dark: true, light: false, scheme: "dark" });

    stubMatchMedia(true);
    localStorage.setItem(themeStorageKey, "light");
    expect(run()).toEqual({ dark: false, light: true, scheme: "light" });
  });

  it("follows the device with System or no choice yet", () => {
    stubMatchMedia(true);
    expect(run()).toEqual({ dark: true, light: false, scheme: "dark" });
    localStorage.setItem(themeStorageKey, "system");
    stubMatchMedia(false);
    expect(run()).toEqual({ dark: false, light: true, scheme: "light" });
  });

  it("leaves the page alone when storage cannot be read", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(run()).toEqual({ dark: false, light: false, scheme: "" });
  });
});
