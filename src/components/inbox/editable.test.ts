import { afterEach, describe, expect, it, vi } from "vitest";

import { imageFiles, isEditable, onOpenCapture, openCapture } from "./editable";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("isEditable", () => {
  it("is true for fields and editable text, and false for anything else", () => {
    document.body.innerHTML = '<input /><textarea></textarea><select></select><div contenteditable="true"></div><p></p>';
    const [input, textarea, select, editable, p] = document.body.children;
    Object.defineProperty(editable, "isContentEditable", { value: true });
    for (const element of [input, textarea, select, editable]) expect(isEditable(element)).toBe(true);
    expect(isEditable(p)).toBe(false);
    expect(isEditable(null)).toBe(false);
    expect(isEditable(window)).toBe(false);
  });
});

describe("imageFiles", () => {
  it("keeps only the images", () => {
    const photo = new File(["x"], "photo.png", { type: "image/png" });
    const text = new File(["x"], "notes.txt", { type: "text/plain" });
    const list = { 0: photo, 1: text, length: 2, [Symbol.iterator]: [photo, text][Symbol.iterator].bind([photo, text]) };
    expect(imageFiles(list as unknown as FileList)).toEqual([photo]);
    expect(imageFiles(null)).toEqual([]);
  });
});

describe("openCapture", () => {
  it("opens the inbox's capture while the inbox has one, and from another page once the inbox has come", () => {
    const open = vi.fn();
    const stop = onOpenCapture(open);
    expect(openCapture()).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    stop();

    window.history.replaceState(null, "", "/notecards");
    expect(openCapture()).toBe(false);
    const arrived = vi.fn();
    const leave = onOpenCapture(arrived);
    expect(arrived).toHaveBeenCalledTimes(1);
    leave();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("does not open the capture on an inbox visited long after N was pressed elsewhere", () => {
    vi.useFakeTimers();
    try {
      window.history.replaceState(null, "", "/notecards");
      expect(openCapture()).toBe(false);
      vi.advanceTimersByTime(60_000);
      const later = vi.fn();
      onOpenCapture(later)();
      expect(later).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
