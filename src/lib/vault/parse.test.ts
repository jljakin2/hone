import { describe, expect, it } from "vitest";

import { findInlineTags, findLinks, parseNoteFile, readFrontmatter, splitFrontmatter } from "./parse";

describe("splitFrontmatter", () => {
  it("separates the frontmatter from the body and keeps the body as written", () => {
    expect(splitFrontmatter("---\ntitle: A\n---\nBody [[Link]]\n")).toEqual({
      frontmatter: "title: A",
      body: "Body [[Link]]\n",
    });
  });

  it("reads a file with no frontmatter as all body", () => {
    expect(splitFrontmatter("Just text\n---\nmore")).toEqual({ frontmatter: null, body: "Just text\n---\nmore" });
  });

  it("needs a closing line, and accepts ... as one", () => {
    expect(splitFrontmatter("---\ntitle: A\nno end")).toEqual({ frontmatter: null, body: "---\ntitle: A\nno end" });
    expect(splitFrontmatter("---\ntitle: A\n...\nBody")).toEqual({ frontmatter: "title: A", body: "Body" });
  });

  it("reads empty frontmatter and frontmatter at the very end", () => {
    expect(splitFrontmatter("---\n---\nBody")).toEqual({ frontmatter: "", body: "Body" });
    expect(splitFrontmatter("---\ntags: a\n---")).toEqual({ frontmatter: "tags: a", body: "" });
  });

  it("saves Windows line breaks as plain LF and drops a byte-order mark", () => {
    expect(splitFrontmatter("﻿---\r\ntitle: A\r\n---\r\nOne\r\nTwo")).toEqual({
      frontmatter: "title: A",
      body: "One\nTwo",
    });
  });
});

describe("readFrontmatter", () => {
  it("reads a title, a kind and a flow list of tags", () => {
    expect(readFrontmatter('title: "Small habits"\nkind: quote\ntags: [habits, "Writing"]')).toEqual({
      title: "Small habits",
      kind: "quote",
      tags: ["habits", "Writing"],
    });
  });

  it("reads tags as a block list, a comma string or a space string, without #", () => {
    expect(readFrontmatter("tags:\n  - one\n  - '#two'\nother: x").tags).toEqual(["one", "two"]);
    expect(readFrontmatter("tags: growth, Habits").tags).toEqual(["growth", "Habits"]);
    expect(readFrontmatter('tags: alpha, Meta, "quoted", \'single\'').tags).toEqual(["alpha", "Meta", "quoted", "single"]);
    expect(readFrontmatter("tags: '#a b'").tags).toEqual(["a", "b"]);
    expect(readFrontmatter("tags:\n- a\n- b\ntitle: T")).toEqual({ title: "T", tags: ["a", "b"] });
  });

  it("reads past YAML comments, as YAML does", () => {
    expect(readFrontmatter("kind: quote # from Seneca\ntags: [a, b] # two")).toEqual({ kind: "quote", tags: ["a", "b"] });
    expect(readFrontmatter("tags: #draft").tags).toEqual([]);
    expect(readFrontmatter("title: 'Not # a comment'").title).toBe("Not # a comment");
  });

  it("reads quoted values as YAML does, with escapes in double quotes and doubled single quotes", () => {
    expect(readFrontmatter('title: "Made \\"here\\": yes \\\\ done"').title).toBe('Made "here": yes \\ done');
    expect(readFrontmatter("title: 'It''s here'").title).toBe("It's here");
    expect(readFrontmatter('source: "Atomic Habits, p. 12"').source).toBe("Atomic Habits, p. 12");
    expect(readFrontmatter("title: \"a # b\"").title).toBe("a # b");
    expect(readFrontmatter('title: "Tab\\there \\x21 \\u00e9 \\U0001F600 \\q \\UFFFFFFFF"').title).toBe(
      "Tab\there ! é 😀 \\q \\UFFFFFFFF",
    );
  });

  it("ignores keys it does not use and values it cannot read", () => {
    expect(readFrontmatter("aliases:\n  - Tiny\ncreated: 2024-01-01\ntitle:\n  - nested")).toEqual({ tags: [] });
    expect(readFrontmatter("not yaml at all")).toEqual({ tags: [] });
  });
});

describe("findInlineTags", () => {
  it("finds #tags, keeps nested ones whole, and skips code and numbers", () => {
    const body = [
      "#start of a line, and #area/money/ in the middle.",
      "A heading is not a tag:",
      "# Heading",
      "Not in `#code` and not a number #2024, nor a link [[Note#heading]].",
      "```",
      "#fenced",
      "```",
      "~~~js",
      "#tilde",
      "~~~",
      "After the fence #done",
    ].join("\n");
    expect(findInlineTags(body)).toEqual(["start", "area/money", "done"]);
  });
});

describe("findLinks", () => {
  it("reads wikilinks with aliases, headings, blocks and folders", () => {
    expect(
      findLinks("[[Habits]] [[ideas/Compounding|compounding]] [[Habits#Why it works]] [[Note#^abc]] [[ Spaced ]]"),
    ).toEqual(["Habits", "ideas/Compounding", "Habits", "Note", "Spaced"]);
  });

  it("reads Markdown links to .md files, relative or encoded, and skips web links", () => {
    expect(
      findLinks(
        "[a](../Habits.md) [b](<Deep work.md>) [c](Deep%20work.md#part) [d](https://example.com/x.md) [e](#top) [f](notes.txt)",
      ),
    ).toEqual(["../Habits.md", "Deep work.md", "Deep work.md"]);
  });

  it("treats embedded notes as links, but not images or other attachments", () => {
    expect(findLinks("![[Other note]] ![[diagram.png]] ![[paper.PDF|a paper]] [[Version 1.2]] ![](pic.jpg)")).toEqual([
      "Other note",
      "Version 1.2",
    ]);
  });

  it("skips links in code, and links to a heading in the same note", () => {
    expect(findLinks("`[[Inline]]`\n```\n[[Fenced]]\n```\n[[#Heading]] [[]] [[|alias]]")).toEqual([]);
  });

  it("strips .md from a wikilink and keeps an undecodable Markdown link as written", () => {
    expect(findLinks("[[Habits.md]] [x](100%25%.md)")).toEqual(["Habits", "100%25%.md"]);
  });
});

describe("parseNoteFile", () => {
  it("makes a note from a file with frontmatter", () => {
    const text = "---\ntitle: Small habits\ntags: [habits, Writing]\nkind: quote\n---\nSee [[Welcome]]. #habits #extra\n";
    expect(parseNoteFile("Habits.md", text)).toEqual({
      ok: true,
      note: {
        path: "Habits.md",
        title: "Small habits",
        body: "See [[Welcome]]. #habits #extra\n",
        frontmatter: "title: Small habits\ntags: [habits, Writing]\nkind: quote",
        kind: "quote",
        source: null,
        page: null,
        tags: ["habits", "Writing", "extra"],
        links: ["Welcome"],
      },
    });
  });

  it("takes the title from the file name and makes the note an idea when it has no kind", () => {
    const parsed = parseNoteFile("ideas/Deep work.MD", "kind: none\n#Focus and #focus");
    expect(parsed).toMatchObject({
      ok: true,
      note: { title: "Deep work", kind: "idea", frontmatter: null, tags: ["Focus"] },
    });
  });

  it("reads a kind in any case, and ignores one that is not a Hone kind", () => {
    expect(parseNoteFile("a.md", "---\nkind: Story\n---\n")).toMatchObject({ note: { kind: "story" } });
    expect(parseNoteFile("a.md", "---\nkind: essay\n---\n")).toMatchObject({ note: { kind: "idea" } });
  });

  it("brings in a note of 500,000 characters whole, in any script, with as much frontmatter", () => {
    for (const letter of ["x", "é", "語", "😀"]) {
      const body = letter.repeat(500_000);
      expect(parseNoteFile("a.md", body)).toMatchObject({ ok: true, note: { body } });
    }
    const front = `note: ${"é".repeat(499_994)}`;
    const body = "é".repeat(500_000);
    expect(parseNoteFile("a.md", `---\n${front}\n---\n${body}`)).toMatchObject({
      ok: true,
      note: { frontmatter: front, body },
    });
  });

  it("refuses what the database would refuse, saying why", () => {
    expect(parseNoteFile("a.md", "x".repeat(500_001))).toEqual({
      ok: false,
      reason: "Longer than 500,000 characters.",
    });
    expect(parseNoteFile("a.md", `---\nnote: ${"x".repeat(500_001)}\n---\n`)).toEqual({
      ok: false,
      reason: "Longer than 500,000 characters.",
    });
    expect(parseNoteFile(`${"t".repeat(301)}.md`, "")).toEqual({
      ok: false,
      reason: "Title longer than 300 characters.",
    });
    expect(parseNoteFile("folder/ .md", "")).toEqual({ ok: false, reason: "No title." });
    const escaped = "\u0001".repeat(300_000);
    expect(parseNoteFile("a.md", `---\nx: ${escaped}\n---\n${escaped}`)).toEqual({
      ok: false,
      reason: "Too large to bring in.",
    });
    expect(parseNoteFile(`${"p/".repeat(500)}a.md`, "")).toEqual({
      ok: false,
      reason: "Path longer than 1,000 characters.",
    });
  });

  it("leaves off a tag too long to keep and names it", () => {
    const long = "t".repeat(61);
    expect(parseNoteFile("a.md", `#${long} #fine`)).toMatchObject({
      ok: true,
      note: { tags: ["fine"] },
      droppedTags: [long],
    });
  });
});
