import { describe, expect, it } from "vitest";

import { firstLine, noteLabel } from "./label";

describe("firstLine", () => {
  it("is the first line with words on it, as the writer typed it", () => {
    expect(firstLine("\n\n  The bridge hums at night  \nmore")).toBe("The bridge hums at night");
  });

  it("leaves out Markdown heading and list marks", () => {
    expect(firstLine("## A heading")).toBe("A heading");
    expect(firstLine("- a list item")).toBe("a list item");
    expect(firstLine("> a quote")).toBe("a quote");
  });

  it("is cut at a word to fit a title", () => {
    const line = firstLine("word ".repeat(100));
    expect(line.length).toBeLessThanOrEqual(300);
    expect(line.endsWith("word")).toBe(true);
  });

  it("is empty when there are no words", () => {
    expect(firstLine("  \n \n")).toBe("");
  });
});

describe("noteLabel", () => {
  it("is the title the writer gave", () => {
    expect(noteLabel({ title: "Paper first", body: "Something else" })).toBe("Paper first");
  });

  it("is the first line of an untitled capture", () => {
    expect(noteLabel({ title: "", body: "A thought\nand more" })).toBe("A thought");
  });

  it("says what an untitled capture with no words holds", () => {
    expect(noteLabel({ title: " ", body: "" })).toBe("Untitled capture");
  });
});
