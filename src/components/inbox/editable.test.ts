import { afterEach, describe, expect, it } from "vitest";

import { focusCapture, imageFiles, isEditable } from "./editable";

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

describe("focusCapture", () => {
  it("puts the cursor in the empty space when the inbox is open", () => {
    expect(focusCapture()).toBe(false);
    document.body.innerHTML = '<textarea id="capture"></textarea>';
    expect(focusCapture()).toBe(true);
    expect(document.activeElement?.id).toBe("capture");
  });
});
