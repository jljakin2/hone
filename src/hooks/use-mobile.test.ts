import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "@/test/match-media";

import { useIsMobile } from "./use-mobile";

afterEach(() => vi.unstubAllGlobals());

describe("useIsMobile", () => {
  it("follows the phone breakpoint as the window changes", () => {
    const media = stubMatchMedia(false);
    const { result, unmount } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);

    media.set(true);
    expect(result.current).toBe(true);
    unmount();
  });
});
