import { describe, expect, it } from "vitest";

import nextConfig from "../../../next.config";

import { linkBatches, noteBatches, parseLinkPairs, parseNoteRows, type NoteRow } from "./batches";
import type { VaultNote } from "./parse";

function note(path: string, body = ""): VaultNote {
  return { path, title: path, body, frontmatter: null, kind: "idea", source: null, page: null, tags: ["t"], links: ["x"] };
}

const row: NoteRow = { path: "a.md", title: "A", body: "", kind: "idea", tags: ["t"], frontmatter: null };

describe("noteBatches", () => {
  it("sends at most 100 notes at a time, without their links", () => {
    const batches = noteBatches(Array.from({ length: 250 }, (_, i) => note(`${i}.md`)));
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 50]);
    expect(batches[0][0]).toEqual({
      path: "0.md",
      title: "0.md",
      body: "",
      kind: "idea",
      tags: ["t"],
      frontmatter: null,
      source: null,
      page: null,
    });
  });

  it("keeps each batch well under the 1MB a server action accepts", () => {
    const long = "é".repeat(100_000);
    const batches = noteBatches([note("a.md", long), note("b.md", long), note("c.md", long)]);
    expect(batches.map((batch) => batch.length)).toEqual([2, 1]);
    for (const batch of batches) expect(new TextEncoder().encode(JSON.stringify(batch)).length).toBeLessThan(600_000);
  });

  it("sends a note of 500,000 characters in a batch of its own that a server action accepts", () => {
    const limit = nextConfig.experimental?.serverActions?.bodySizeLimit;
    expect(limit).toBe("4mb");
    const long = { ...note("long.md", "😀".repeat(500_000)), frontmatter: "é".repeat(500_000) };
    const batches = noteBatches([note("a.md"), long, note("b.md")]);
    expect(batches.map((batch) => batch.map((row) => row.path))).toEqual([["a.md"], ["long.md"], ["b.md"]]);
    expect(new TextEncoder().encode(JSON.stringify(batches[1])).length).toBeLessThan(4 * 1024 * 1024);
  });
});

describe("linkBatches", () => {
  it("sends at most 2,000 links at a time", () => {
    const links = Array.from({ length: 4500 }, (_, i): [string, string] => [`${i}.md`, "x.md"]);
    expect(linkBatches(links).map((batch) => batch.length)).toEqual([2000, 2000, 500]);
  });
});

describe("parseNoteRows", () => {
  it("accepts a batch the browser built", () => {
    expect(parseNoteRows([row, { ...row, path: "b.md", kind: "quote", frontmatter: "a: 1" }])).toHaveLength(2);
    expect(parseNoteRows([{ ...row, body: "😀".repeat(500_000), frontmatter: "f".repeat(500_000) }])).toHaveLength(1);
  });

  it("refuses anything the database would refuse", () => {
    const bad: unknown[] = [
      "not a list",
      [],
      Array.from({ length: 101 }, (_, i) => ({ ...row, path: `${i}.md` })),
      [{ ...row, path: "" }],
      [{ ...row, path: "p".repeat(1001) }],
      [{ ...row, title: " " }],
      [{ ...row, title: "t".repeat(301) }],
      [{ ...row, body: "b".repeat(500_001) }],
      [{ ...row, frontmatter: "f".repeat(500_001) }],
      [{ ...row, frontmatter: 1 }],
      [{ ...row, kind: "essay" }],
      [{ ...row, tags: "t" }],
      [{ ...row, tags: [" "] }],
      [{ ...row, tags: ["t".repeat(61)] }],
      [{ ...row, tags: Array.from({ length: 201 }, (_, i) => `t${i}`) }],
      [null],
    ];
    for (const value of bad) expect(parseNoteRows(value)).toBeNull();
  });
});

describe("parseLinkPairs", () => {
  it("accepts pairs of paths and refuses anything else", () => {
    expect(parseLinkPairs([["a.md", "b.md"]])).toEqual([["a.md", "b.md"]]);
    for (const value of [
      {},
      [],
      [["a.md"]],
      [["a.md", 2]],
      [["a.md", ""]],
      [["a.md", "p".repeat(1001)]],
      Array.from({ length: 2001 }, () => ["a.md", "b.md"]),
    ]) {
      expect(parseLinkPairs(value)).toBeNull();
    }
  });
});
