import { describe, expect, it } from "vitest";

import { readNote } from "./parse";
import { joinScaffold, scaffoldDate, splitScaffold, withSource, withTag, withTitle } from "./scaffold";

// The lines Hone keeps out of sight are the writer's file all the same: these
// show that reading a text never changes it, and that an edit to the words, a
// tag or the source changes only what was edited.

const woman = [
  "2022-07-24",
  "Tags: [[growth|#growth]], [[mindfulness|#mindfulness]]",
  "# Woman who searched for herself",
  "",
  "# 🦉 Lesson of the story",
  "What you look for is already here.",
  "",
  "# 🗣️ Story",
  "A woman searched everywhere for herself.",
  "",
  "# ℹ️ Source",
  "Sam Harris on Tim Ferriss podcast #599 as a sample of his Waking Up podcast",
  "",
].join("\n");
const said = "Sam Harris on Tim Ferriss podcast #599 as a sample of his Waking Up podcast";
const note = { title: "Woman who searched for herself", source: said, fromVault: true };

const texts = [
  woman,
  woman.trimEnd(),
  "",
  "2022-07-24",
  "2022-07-24\n",
  "# Woman who searched for herself",
  "Tags:\n# Woman who searched for herself\n# Source\nx",
  "2025-02-10 10:46\n\nSource: [[Deep Work]]\nTags: [[a]] [[b]]\n\n# Woman who searched for herself\n\nWords.\n",
  "Words first.\n\n2022-07-24\nTags: [[a]]\n",
  "```\n# Source\n```\n\n## Source\n\n- [[Deep Work]]\n",
  "Words.\r\n\r\n# Source\r\nOne\r\n",
  "Words.\n\n## Source\nOne\nTwo\n",
  "# Another heading\n\nWords.\n\n## Sources:\n",
];

describe("a vault file's scaffolding", () => {
  it.each(texts)("is cut and joined again to exactly the text: %j", (text) => {
    for (const source of [said, null, "One", "Deep Work"]) {
      for (const fromVault of [true, false]) {
        expect(joinScaffold(splitScaffold(text, { ...note, source, fromVault }))).toBe(text);
      }
    }
  });

  it("leaves only the words in view, and reads the day and the source the import reads", () => {
    const cut = splitScaffold(woman, note);
    expect(cut.visible).toBe(
      "# 🦉 Lesson of the story\nWhat you look for is already here.\n\n# 🗣️ Story\nA woman searched everywhere for herself.",
    );
    expect(scaffoldDate(cut.head)).toBe("2022-07-24");
    expect(readNote("3. 🧱 Primitives/Stories/Woman who searched for herself.md", null, woman).note.source).toBe(said);
  });

  it("keeps a Source section in view when it is not what the note's source says, and in a note made in Hone", () => {
    expect(splitScaffold(woman, { ...note, source: "Something else" }).tail).toBe("");
    expect(splitScaffold(woman, { ...note, fromVault: false })).toEqual({ head: "", visible: woman, tail: "" });
  });

  it("changes only the words when the words are edited, wherever they end", () => {
    const cut = splitScaffold(woman, note);
    for (const words of ["New words.", "New words.\n", ""]) {
      const text = joinScaffold({ ...cut, visible: words });
      expect(text.startsWith(cut.head)).toBe(true);
      expect(text.endsWith(cut.tail)).toBe(true);
      const again = splitScaffold(text, note);
      if (words) expect(again.head).toBe(cut.head);
      expect(again.visible.trimEnd()).toBe(words.trimEnd());
      expect(readNote("x.md", null, text).note.source).toBe(said);
    }
    // Words typed into a text that was only scaffolding never run into it.
    const bare = splitScaffold("2022-07-24\nTags:\n# T\n# Source\nx", { title: "T", source: "x", fromVault: true });
    expect(joinScaffold({ ...bare, visible: "abc" })).toBe("2022-07-24\nTags:\n# T\nabc\n\n# Source\nx");
    expect(joinScaffold({ head: "2022-07-24", visible: "abc", tail: "" })).toBe("2022-07-24\nabc");
  });

  it("adds a tag to the Tags line as the vault writes one, and takes one off", () => {
    const cut = splitScaffold(woman, note);
    const line = (scaffold: typeof cut) => scaffold.head.split("\n")[1];
    expect(line(withTag(cut, note.title, "calm", true))).toBe("Tags: [[growth|#growth]], [[mindfulness|#mindfulness]], [[calm|#calm]]");
    expect(line(withTag(cut, note.title, "Growth", true))).toBe(line(cut));
    expect(line(withTag(cut, note.title, "growth", false))).toBe("Tags: [[mindfulness|#mindfulness]]");
    expect(line(withTag(cut, note.title, "mindfulness", false))).toBe("Tags: [[growth|#growth]]");
    expect(line(withTag(withTag(cut, note.title, "growth", false), note.title, "mindfulness", false))).toBe("Tags:");
    expect(line(withTag(withTag(withTag(cut, note.title, "growth", false), note.title, "mindfulness", false), note.title, "new one", true))).toBe(
      "Tags: [[new one|#new one]]",
    );
    const spaced = splitScaffold("Tags: [[a]] [[🏷️ Tags/b|#b]] #c\n# T\n", { title: "T", source: null, fromVault: true });
    expect(withTag(spaced, "T", "d", true).head).toBe("Tags: [[a]] [[🏷️ Tags/b|#b]] #c [[d|#d]]\n# T\n");
    expect(withTag(spaced, "T", "b", false).head).toBe("Tags: [[a]] #c\n# T\n");
    expect(withTag(spaced, "T", "c", false).head).toBe("Tags: [[a]] [[🏷️ Tags/b|#b]]\n# T\n");
    // Each tag the line gives is one the import reads back.
    const tagged = joinScaffold(withTag(cut, note.title, "calm", true));
    expect(joinScaffold(withTag(splitScaffold(tagged, note), note.title, "calm", false))).toBe(woman);
  });

  it("rewrites the text's own word on its source, and the heading that repeats the title", () => {
    const cut = splitScaffold(woman, note);
    const linked = joinScaffold(withSource(cut, note.title, "[[Waking Up]]"));
    expect(linked).toBe(woman.replace(said, "[[Waking Up]]"));
    expect(readNote("x.md", null, linked).note).toMatchObject({ source: "Waking Up", sourceLinks: ["Waking Up"] });
    const cleared = joinScaffold(withSource(cut, note.title, ""));
    expect(cleared).toBe(woman.replace(said, ""));
    const back = splitScaffold(cleared, { ...note, source: null });
    expect(back.tail).not.toBe("");
    expect(joinScaffold(withSource(back, note.title, said))).toBe(woman);

    const above = splitScaffold("Source: [[Deep Work]]\nTags: [[a]]\n\n# T\n\nWords.\n", { title: "T", source: "Deep Work", fromVault: true });
    expect(withSource(above, "T", "Range").head).toBe("Source: Range\nTags: [[a]]\n\n# T\n\n");
    expect(withSource(above, "T", "").head).toBe("Source:\nTags: [[a]]\n\n# T\n\n");

    expect(withTitle(cut, note.title, "Woman who found herself").head.split("\n")[2]).toBe("# Woman who found herself");
    expect(withTitle(cut, note.title, "  ").head).toBe(cut.head);
  });
});
