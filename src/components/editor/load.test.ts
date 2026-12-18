import { afterEach, describe, expect, it, vi } from "vitest";

vi.unmock("@/components/editor/load");

const { loadEditor, loadedEditor, onEditorLoaded, warmEditor } = await import("./load");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("loading the editor", () => {
  it("is not there until asked for, then loads once and tells whoever waits", async () => {
    expect(loadedEditor()).toBeNull();
    const told = vi.fn();
    const stop = onEditorLoaded(told);
    const first = loadEditor();
    expect(loadEditor()).toBe(first);
    const loaded = await first;
    expect(typeof loaded.createEditor).toBe("function");
    expect(loadedEditor()).toBe(loaded);
    expect(told).toHaveBeenCalledTimes(1);
    stop();
  });

  it("starts loading when the browser is idle, or after a second where it cannot say", () => {
    const idle = vi.fn(() => 7);
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", idle);
    vi.stubGlobal("cancelIdleCallback", cancel);
    warmEditor()();
    expect(idle).toHaveBeenCalledWith(expect.any(Function), { timeout: 3000 });
    expect(cancel).toHaveBeenCalledWith(7);

    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();
    const stop = warmEditor();
    expect(vi.getTimerCount()).toBe(1);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});
