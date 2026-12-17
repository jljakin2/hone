import { fireEvent, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { holdKeys, imageFiles, isEditable, onOpenCapture, openCapture, typeIntoCapture } from "./editable";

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
  it("opens the capture while something can, and once something can when nothing can yet", () => {
    const open = vi.fn();
    const stop = onOpenCapture(open);
    openCapture();
    expect(open).toHaveBeenCalledTimes(1);
    stop();

    openCapture();
    const arrived = vi.fn();
    const leave = onOpenCapture(arrived);
    expect(arrived).toHaveBeenCalledTimes(1);
    leave();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("does not open the capture long after it was asked for", () => {
    vi.useFakeTimers();
    try {
      openCapture();
      vi.advanceTimersByTime(60_000);
      const later = vi.fn();
      onOpenCapture(later)();
      expect(later).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("holdKeys", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  /** The capture's field arriving, and the cursor going to it, as the dialog does. */
  function arrive(value = "") {
    const field = document.createElement("textarea");
    field.id = "capture";
    field.value = value;
    document.body.append(field);
    field.focus();
    return field;
  }

  it("types every key pressed while the capture opens into it, in order, and stops", async () => {
    holdKeys([{ key: "H" }]);
    for (const key of ["e", "l", "x", "Backspace", "l", "o", "Enter", "!"]) {
      expect(fireEvent.keyDown(document.body, { key })).toBe(false);
    }
    // Not keys the capture takes: left as they are.
    expect(fireEvent.keyDown(document.body, { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: "c", metaKey: true })).toBe(true);
    const field = arrive();
    await waitFor(() => expect(field.value).toBe("Hello\n!"));
    // The capture has the cursor now: keys are its own.
    expect(fireEvent.keyDown(document.body, { key: "z" })).toBe(true);
  });

  it("puts the held words in before a held key that closes the capture", async () => {
    holdKeys();
    for (const key of ["h", "i", "Escape"]) fireEvent.keyDown(document.body, { key });
    const field = arrive();
    const closed = new Promise<string>((resolve) =>
      field.addEventListener("keydown", (event) => resolve(`${event.key}:${field.value}`)),
    );
    expect(await closed).toBe("Escape:hi");
  });

  it("leaves keys meant for another field alone, and gives held words to it should the capture never come", () => {
    vi.useFakeTimers();
    try {
      holdKeys();
      fireEvent.keyDown(document.body, { key: "h" });
      fireEvent.keyDown(document.body, { key: "i" });
      const search = document.createElement("input");
      document.body.append(search);
      search.focus();
      expect(fireEvent.keyDown(search, { key: "x" })).toBe(true);
      vi.advanceTimersByTime(10_000);
      expect(search.value).toBe("hi");
    } finally {
      vi.useRealTimers();
    }
  });

  it("still types the held keys into a capture that never took the cursor, and gives it the cursor", async () => {
    vi.useFakeTimers();
    try {
      holdKeys();
      for (const key of ["h", "i"]) fireEvent.keyDown(document.body, { key });
      const field = document.createElement("textarea");
      field.id = "capture";
      document.body.append(field);
      vi.advanceTimersByTime(10_000);
      expect(field.value).toBe("hi");
      expect(document.activeElement).toBe(field);
    } finally {
      vi.useRealTimers();
    }
  });

  it("types nothing, and holds nothing, when the capture already has the cursor", () => {
    const field = arrive("Already");
    holdKeys();
    expect(fireEvent.keyDown(document.body, { key: "x" })).toBe(true);
    expect(field.value).toBe("Already");
  });
});

describe("typeIntoCapture", () => {
  it("puts words where the capture's cursor is, as typing would, and says when there is no capture", () => {
    expect(typeIntoCapture("lost")).toBe(false);
    const field = document.createElement("textarea");
    field.id = "capture";
    field.value = "ab";
    document.body.append(field);
    field.setSelectionRange(1, 1);
    const input = vi.fn();
    field.addEventListener("input", input);
    expect(typeIntoCapture("X")).toBe(true);
    expect(field.value).toBe("aXb");
    expect(input).toHaveBeenCalledTimes(1);
    field.remove();
  });
});
