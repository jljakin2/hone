import { describe, expect, it } from "vitest";

import { osOf } from "./device";

const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Safari/605.1.15";

describe("osOf", () => {
  it("tells an iPad asking for the desktop site from a Mac by its touch screen", () => {
    expect(osOf(mac, true)).toBe("ios");
    expect(osOf(mac, false)).toBe("mac");
  });

  it("reads iPhones, Windows and the rest", () => {
    expect(osOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)", true)).toBe("ios");
    expect(osOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", false)).toBe("windows");
    expect(osOf("Mozilla/5.0 (Linux; Android 15; Pixel 9)", true)).toBe("other");
  });
});
