import { describe, expect, it } from "vitest";

import { buildExport, fetchImages, fileName, type Export, type ExportData, type ExportNote } from "./export";
import { planImport, readVault, type VaultFile } from "./plan";

function note(id: string, fields: Partial<ExportNote>): ExportNote {
  return {
    id,
    title: id,
    body: "",
    kind: "idea",
    inInbox: false,
    source: null,
    sourcePath: null,
    frontmatter: null,
    tags: [],
    images: [],
    createdAt: "2026-12-15T00:00:00Z",
    ...fields,
  };
}

const exportOf = (data: Omit<ExportData, "tags" | "vaultFiles"> & Partial<Pick<ExportData, "tags" | "vaultFiles">>) =>
  buildExport({ tags: [], vaultFiles: [], ...data });

function fileText(exported: Export, path: string) {
  return exported.files.find((file) => file.path === path)?.text;
}

function changesOf(exported: Export, path: string) {
  return exported.differences.find((difference) => difference.path === path)?.changes ?? [];
}

/** Reads exported files back the way card 6's import does, into an empty workspace. */
async function reimport(exported: Export) {
  const files: VaultFile[] = exported.files.map(({ path, text }) => ({
    path,
    size: text.length,
    text: async () => text,
    blob: async () => new Blob([text]),
  }));
  const plan = planImport(await readVault(files), { paths: [], tags: [], files: [] });
  return {
    notes: plan.notes.map(({ path, title, kind, tags, body }) => ({ path, title, kind, tags: [...tags].sort((a, b) => a.localeCompare(b)), body })),
    links: plan.links,
  };
}

describe("fileName", () => {
  it("replaces characters a file name cannot hold and keeps the rest", async () => {
    expect(fileName("Why? Because: a/b")).toBe("Why- Because- a-b");
    expect(fileName('Pipes | "quotes" <tags> * [[x]] #h ^b')).toBe("Pipes - -quotes- -tags- - --x-- -h -b");
    expect(fileName("  .hidden  ")).toBe("hidden");
    expect(fileName("???")).toBe("---");
    expect(fileName("...")).toBe("Untitled");
  });
});

describe("buildExport", () => {
  it("writes an imported note back to its path exactly as it came in", async () => {
    const exported = await exportOf({
      notes: [
        note("h", {
          title: "Small habits",
          kind: "quote",
          sourcePath: "Habits.md",
          frontmatter: "title: Small habits\ntags: [habits, Writing]\nkind: quote\naliases:\n  - Tiny habits",
          tags: ["habits", "Writing"],
          body: "Habits compound.\n",
        }),
        note("c", {
          title: "Compounding",
          sourcePath: "ideas/Compounding.md",
          frontmatter: 'tags: "growth, Habits"',
          // "habits" is the workspace's spelling; Obsidian does not mind the case.
          tags: ["area/money", "growth", "habits"],
          body: "Gains. #area/money\n",
        }),
        note("w", { title: "Welcome", sourcePath: "Welcome.md", tags: ["start"], body: "Hi. #start\n" }),
        note("e", { title: "Empty", sourcePath: "Empty.md", frontmatter: "", body: "x" }),
      ],
      links: [],
    });

    expect(fileText(exported, "Habits.md")).toBe(
      "---\ntitle: Small habits\ntags: [habits, Writing]\nkind: quote\naliases:\n  - Tiny habits\n---\nHabits compound.\n",
    );
    expect(fileText(exported, "ideas/Compounding.md")).toBe('---\ntags: "growth, Habits"\n---\nGains. #area/money\n');
    expect(fileText(exported, "Welcome.md")).toBe("Hi. #start\n");
    expect(fileText(exported, "Empty.md")).toBe("---\n---\nx");
    expect(exported.differences).toEqual([]);
  });

  it("updates only the title, tags and kind lines that changed, and keeps every other key", async () => {
    const exported = await exportOf({
      notes: [
        note("h", {
          title: "Habits, edited",
          kind: "story",
          sourcePath: "Habits.md",
          frontmatter: "title: Small habits\ntags: [habits, Writing]\nkind: quote\naliases:\n  - Tiny habits\ncreated: 2024-01-01",
          tags: ["habits", "focus"],
        }),
        note("d", { title: "Deep work", kind: "experiment", sourcePath: "ideas/Deep work.md", frontmatter: "kind: experiment" }),
        note("n", { title: "Renamed", kind: "question", sourcePath: "Plain.md", tags: ["new tag"] }),
      ],
      links: [],
    });

    expect(fileText(exported, "Habits.md")).toBe(
      '---\ntitle: Habits, edited\ntags:\n  - habits\n  - focus\nkind: story\naliases:\n  - Tiny habits\ncreated: 2024-01-01\n---\n',
    );
    expect(changesOf(exported, "Habits.md")).toEqual(["Frontmatter: title, tags and kind updated."]);
    expect(fileText(exported, "ideas/Deep work.md")).toBe("---\nkind: experiment\n---\n");
    expect(fileText(exported, "Plain.md")).toBe("---\ntitle: Renamed\ntags:\n  - new-tag\nkind: question\n---\n");
    expect(changesOf(exported, "Plain.md")).toEqual([
      "Frontmatter added for title, tags and kind.",
      "Tag “new tag” comes back as “new-tag”: Obsidian tags have no spaces, commas or #.",
    ]);
  });

  it("drops the tags line when no tag is left outside the text", async () => {
    const exported = await exportOf({
      notes: [note("a", { sourcePath: "a.md", frontmatter: "tags:\n  - gone\naliases: [x]", body: "" })],
      links: [],
    });
    expect(fileText(exported, "a.md")).toBe("---\naliases: [x]\n---\n");
    expect(changesOf(exported, "a.md")).toEqual(["Frontmatter: tags updated."]);
  });

  it("names notes made in Hone after their titles, never over another note's path", async () => {
    const exported = await exportOf({
      notes: [
        note("i", { title: "Habits", sourcePath: "habits.md" }),
        note("a", { title: "Habits", kind: null, inInbox: true, body: "Made here." }),
        note("b", { title: "What? Why", tags: ["x"] }),
        note("c", { title: "Habits" }),
      ],
      links: [],
    });

    expect(exported.files.map((file) => file.path)).toEqual(["Habits 2.md", "Habits 3.md", "habits.md", "What- Why.md"]);
    expect(fileText(exported, "Habits 2.md")).toBe("---\ntitle: Habits\n---\nMade here.");
    expect(fileText(exported, "What- Why.md")).toBe("---\ntitle: What? Why\ntags:\n  - x\n---\n");
    expect(changesOf(exported, "Habits 2.md")).toEqual([
      "Made in Hone.",
      "Saved as “Habits 2.md”: another note has that file name.",
      "In the inbox: it comes back filed as an idea.",
    ]);
    expect(changesOf(exported, "What- Why.md")).toEqual([
      "Made in Hone.",
      "Saved as “What- Why.md”: some characters in the title cannot go in a file name.",
    ]);
    // The file name is lower case, so the title goes in the frontmatter to come back as written.
    expect(changesOf(exported, "habits.md")).toEqual(["Frontmatter added for title."]);
    expect(exported.counts).toEqual({ notes: 4, madeInHone: 3, tags: 1, tagsLeftOut: 0, links: 0, images: 0, vaultFiles: 0, differences: 4 });
  });

  it("never writes a note outside the folder, whatever path it came in with", async () => {
    const exported = await exportOf({
      notes: [note("a", { title: "Escape", sourcePath: "../../Escape.md" }), note("b", { title: "Root", sourcePath: "/Root.md" })],
      links: [],
    });
    expect(exported.files.map((file) => file.path)).toEqual(["Escape.md", "Root.md"]);
    expect(changesOf(exported, "Escape.md")).toEqual([
      "Saved as “Escape.md”: “../../Escape.md” is not a path inside the folder.",
    ]);
  });

  it("adds links made in Hone under a Links heading, path-qualified when names repeat", async () => {
    const exported = await exportOf({
      notes: [
        note("a", { title: "A", sourcePath: "A.md", body: "Text." }),
        note("b", { title: "B", sourcePath: "one/B.md" }),
        note("b2", { title: "B", sourcePath: "two/B.md" }),
        note("c", { title: "C", sourcePath: "C.md", body: "See [[A]]." }),
        note("h", { title: "Hash # note" }),
      ],
      links: [
        ["a", "b"],
        ["a", "b2"],
        ["a", "c"],
        ["a", "h"],
      ],
    });

    expect(fileText(exported, "A.md")).toBe("Text.\n\n## Links\n\n- [[Hash - note]]\n- [[one/B]]\n- [[two/B]]\n");
    expect(fileText(exported, "C.md")).toBe("See [[A]].");
    expect(changesOf(exported, "A.md")).toEqual(["3 links made in Hone added under “## Links”."]);
    expect(exported.counts.links).toBe(4);
  });

  it("writes a Markdown link where a wikilink cannot name the file, and the import reads it back", async () => {
    const exported = await exportOf({
      notes: [
        note("a", { title: "A", sourcePath: "a/b/A.md", body: "x\n" }),
        note("c", { title: "C# (notes)?", sourcePath: "C# (notes)?.md" }),
      ],
      links: [["a", "c"]],
    });
    expect(fileText(exported, "a/b/A.md")).toBe("x\n\n## Links\n\n- [C# (notes)?](../../C%23%20%28notes%29%3F.md)\n");
    expect((await reimport(exported)).links).toEqual([["a/b/A.md", "C# (notes)?.md"]]);
  });

  it("lists tags and links in the text that the note no longer has", async () => {
    const exported = await exportOf({
      notes: [
        note("a", { title: "A", sourcePath: "A.md", body: "#kept #dropped [[B]]", tags: ["kept"] }),
        note("b", { title: "B", sourcePath: "B.md" }),
      ],
      links: [],
    });
    expect(changesOf(exported, "A.md")).toEqual([
      "#dropped is in its text, so it comes back tagged “dropped”.",
      "“B” in its text points at B.md, so it comes back linked to B, which it is not linked to in Hone.",
    ]);
  });

  it("keeps a text that starts with --- in the text, behind an empty frontmatter", async () => {
    const exported = await exportOf({ notes: [note("p", { title: "Plan", body: "---\nstep one\n---\nrest" })], links: [] });
    expect(fileText(exported, "Plan.md")).toBe("---\n---\n---\nstep one\n---\nrest");
    expect(changesOf(exported, "Plan.md")).toContain(
      "Empty frontmatter added, so the --- line the text starts with stays in the text.",
    );
  });

  it("writes a note's source and says the import does not read it back, and lists filed inbox notes", async () => {
    const exported = await exportOf({
      notes: [note("q", { title: "Quote", kind: "quote", inInbox: true, source: "Atomic Habits, p. 12" })],
      links: [],
    });
    expect(fileText(exported, "Quote.md")).toBe("---\nkind: quote\nsource: Atomic Habits, p. 12\n---\n");
    expect(changesOf(exported, "Quote.md")).toEqual([
      "Made in Hone.",
      "In the inbox: it comes back filed.",
      "Its source is written as source: in the frontmatter, which an import does not read back yet.",
    ]);
  });

  it("puts a note's images in the attachments folder and embeds them at the end of its text", async () => {
    const exported = await exportOf({
      notes: [
        note("c", {
          title: "Seen by the river",
          body: "Seen by the river",
          kind: null,
          inInbox: true,
          images: [
            { name: "a1.png", url: "https://files.test/a1" },
            { name: "b2.webp", url: "https://files.test/b2" },
          ],
        }),
        note("e", { title: "Empty", images: [{ name: "c3.jpg", url: "https://files.test/c3" }] }),
      ],
      links: [],
    });
    expect(fileText(exported, "Seen by the river.md")).toBe("Seen by the river\n\n![[a1.png]]\n![[b2.webp]]\n");
    expect(fileText(exported, "Empty.md")).toBe("![[c3.jpg]]\n");
    expect(exported.attachments).toEqual([
      { path: "attachments/a1.png", url: "https://files.test/a1" },
      { path: "attachments/b2.webp", url: "https://files.test/b2" },
      { path: "attachments/c3.jpg", url: "https://files.test/c3" },
    ]);
    expect(exported.counts.images).toBe(3);
    expect(changesOf(exported, "Seen by the river.md")).toEqual([
      "Made in Hone.",
      "In the inbox: it comes back filed as an idea.",
      "2 images saved in attachments/ and embedded at the end.",
    ]);
  });

  it("writes each vault image back to its own path, and lists one it cannot write with why", async () => {
    const exported = await exportOf({
      notes: [
        note("h", { title: "Habits", sourcePath: "Habits.md", body: "![[diagram.png]]" }),
        note("c", { title: "Capture", images: [{ name: "a1.png", url: "https://files.test/a1" }] }),
      ],
      links: [],
      vaultFiles: [
        { path: "ideas/diagram.png", url: "https://files.test/diagram" },
        { path: "never embedded.jpg", url: "https://files.test/loose" },
        { path: "unsigned.gif", url: null },
        { path: "attachments/A1.png", url: "https://files.test/clash" },
        { path: "../outside.png", url: "https://files.test/outside" },
      ],
    });

    // The embed is written as it came in.
    expect(fileText(exported, "Habits.md")).toBe("![[diagram.png]]");
    expect(exported.vaultImages).toEqual([
      { path: "ideas/diagram.png", url: "https://files.test/diagram" },
      { path: "never embedded.jpg", url: "https://files.test/loose" },
    ]);
    expect(exported.missing).toEqual([
      { path: "../outside.png", reason: "Its path is not a path inside the folder." },
      { path: "attachments/A1.png", reason: "Another file in the export has this path." },
      { path: "unsigned.gif", reason: "It could not be read from storage." },
    ]);
    expect(exported.counts.vaultFiles).toBe(5);
    expect(changesOf(exported, "Habits.md")).toEqual([]);
  });

  it("reads every image's bytes, and lists a vault image it cannot fetch rather than leave it out", async () => {
    const exported = await exportOf({
      notes: [note("c", { title: "Capture", images: [{ name: "a1.png", url: "https://files.test/a1" }] })],
      links: [],
      vaultFiles: [
        { path: "b.png", url: "https://files.test/b" },
        { path: "gone.png", url: "https://files.test/gone" },
        { path: "offline.png", url: "https://files.test/offline" },
        { path: "unsigned.png", url: null },
      ],
    });
    const read = async (url: string) => {
      if (url.endsWith("offline")) throw new Error("offline");
      if (url.endsWith("gone")) return new Response(null, { status: 404 });
      return new Response(new Uint8Array([1, 2, url.length]));
    };

    const { bytes, missing } = await fetchImages(exported, read);
    expect(Object.keys(bytes)).toEqual(["attachments/a1.png", "b.png"]);
    expect(bytes["b.png"]).toEqual(new Uint8Array([1, 2, "https://files.test/b".length]));
    expect(missing).toEqual([
      { path: "gone.png", reason: "It could not be read from storage." },
      { path: "offline.png", reason: "It could not be read from storage." },
      { path: "unsigned.png", reason: "It could not be read from storage." },
    ]);

    // A capture's image that cannot be read still stops the export, as before.
    await expect(fetchImages(exported, async () => new Response(null, { status: 500 }))).rejects.toThrow();
  });

  it("names notes made in Hone in the order they were made, and writes a tag once", async () => {
    const exported = await exportOf({
      notes: [
        note("z", { title: "Same", createdAt: "2026-12-02T00:00:00Z", tags: ["a b", "a-b"] }),
        note("y", { title: "Same", createdAt: "2026-12-01T00:00:00Z" }),
      ],
      links: [["z", "gone"]],
    });
    expect(exported.files.map(({ id, path }) => [id, path])).toEqual([
      ["z", "Same 2.md"],
      ["y", "Same.md"],
    ]);
    expect(fileText(exported, "Same 2.md")).toBe("---\ntitle: Same\ntags:\n  - a-b\n---\n");
    // A link to a note deleted while the export was read is left out.
    expect(exported.counts.links).toBe(0);
  });

  it("gives a second name to an imported path that differs from another only in case", async () => {
    const exported = await exportOf({
      notes: [note("u", { title: "Ideas", sourcePath: "Ideas.md" }), note("l", { title: "ideas", sourcePath: "ideas.md" })],
      links: [],
    });
    expect(exported.files.map((file) => file.path)).toEqual(["ideas 2.md", "Ideas.md"]);
    expect(changesOf(exported, "ideas 2.md")).toEqual([
      "Saved as “ideas 2.md”: “Ideas.md” differs from “ideas.md” only in case.",
      "Frontmatter added for title.",
    ]);
  });

  it("lists tags that are on no note, since a vault keeps tags only on notes", async () => {
    const exported = await exportOf({
      notes: [note("a", { title: "A", tags: ["kept"] })],
      links: [],
      tags: ["kept", "keys", "alpha"],
    });
    expect(exported.notices).toEqual(["Tags on no note aren’t exported: alpha, keys. A vault keeps tags only on notes."]);
    expect(exported.counts).toMatchObject({ tags: 1, tagsLeftOut: 2, differences: 2 });
  });

  it("says when a tag comes back spelled as the first note to write it spells it", async () => {
    const exported = await exportOf({
      notes: [
        note("a", { title: "A", sourcePath: "A.md", body: "#mixedcase", tags: ["MixedCase"] }),
        note("b", { title: "B", sourcePath: "B.md", body: "#MixedCase", tags: ["MixedCase"] }),
      ],
      links: [],
      tags: ["MixedCase"],
    });
    expect(exported.notices).toEqual(["Tag “MixedCase” comes back as “mixedcase”: A is the first note to write it that way."]);
    expect(exported.differences).toEqual([]);
  });

  it("claims nothing for a #tag the import leaves off", async () => {
    const exported = await exportOf({
      notes: [note("a", { title: "A", sourcePath: "A.md", body: `#${"t".repeat(61)}` })],
      links: [],
    });
    expect(exported.differences).toEqual([]);
  });

  it("keeps a link whose note is renamed for a case clash, and says where the text's link points now", async () => {
    const exported = await exportOf({
      notes: [
        note("C", { title: "Case", sourcePath: "Case.md" }),
        note("c", { title: "case", sourcePath: "case.md" }),
        note("k", { title: "Keys", sourcePath: "Keys.md", body: "[[Case]]" }),
      ],
      links: [["c", "k"]],
    });
    expect(fileText(exported, "case 2.md")).toBe("---\ntitle: case\n---\n## Links\n\n- [[Keys]]\n");
    expect(changesOf(exported, "case 2.md")).toEqual([
      "Saved as “case 2.md”: “Case.md” differs from “case.md” only in case.",
      "Frontmatter added for title.",
      "1 link made in Hone added under “## Links”.",
    ]);
    expect(changesOf(exported, "Keys.md")).toEqual([
      "“Case” in its text points at Case.md, so it comes back linked to Case, which it is not linked to in Hone.",
    ]);
  });

  it("says when a note, or a link to it, does not come back, and when a title or text does not", async () => {
    const exported = await exportOf({
      notes: [
        note("long", { title: "Long", sourcePath: "Long.md", body: "x".repeat(500_000) }),
        note("s", { title: "Short", sourcePath: "Short.md" }),
        note("p", { title: " Padded " }),
        note("b", { title: "Bom", sourcePath: "Bom.md", body: "\uFEFFText" }),
      ],
      links: [["s", "long"]],
    });
    expect(changesOf(exported, "Long.md")).toEqual([
      "1 link made in Hone added under “## Links”.",
      "It does not come back on import: Longer than 500,000 characters.",
      "The link to Short does not come back on import.",
    ]);
    expect(changesOf(exported, "Short.md")).toEqual(["The link to Long does not come back on import."]);
    expect(changesOf(exported, "Padded.md")).toEqual([
      "Made in Hone.",
      "Saved as “Padded.md”: some characters in the title cannot go in a file name.",
      "It comes back titled “Padded”.",
    ]);
    expect(changesOf(exported, "Bom.md")).toEqual(["Its text comes back changed."]);
  });

  it("writes a note of 500,000 characters back as it came in, and the import reads it back whole", async () => {
    const frontmatter = "title: Long\naliases: [long]";
    const body = "Words, é and 😀. ".repeat(31_250);
    const exported = await exportOf({
      notes: [note("l", { title: "Long", sourcePath: "Long.md", frontmatter, body })],
      links: [],
    });
    expect([...body]).toHaveLength(500_000);
    expect(fileText(exported, "Long.md")).toBe(`---\n${frontmatter}\n---\n${body}`);
    expect(exported.differences).toEqual([]);
    expect((await reimport(exported)).notes).toEqual([{ path: "Long.md", title: "Long", kind: "idea", tags: [], body }]);
  });

  it("gives back the same notes, tags and links when the export is imported again", async () => {
    const exported = await exportOf({
      notes: [
        note("h", {
          title: "Small habits",
          kind: "quote",
          sourcePath: "Habits.md",
          frontmatter: "title: Small habits\ntags: [habits, Writing]\nkind: quote",
          tags: ["habits", "Writing", "added"],
          body: "Habits, like [[ideas/Compounding|compounding]].\n",
        }),
        note("c", { title: "Compounding", sourcePath: "ideas/Compounding.md", tags: ["area/money"], body: "#area/money" }),
        note("m", { title: 'Made "here": yes', kind: "story", tags: ["Writing"], body: "Mine." }),
        note("m2", { title: "Made \"here\": yes", kind: "question" }),
        note("x", { title: "Compounding", body: "Another one." }),
      ],
      links: [
        ["h", "c"],
        ["c", "m"],
        ["m", "m2"],
        ["x", "h"],
      ],
    });

    const again = await reimport(exported);
    expect(again.notes.map(({ title, kind, tags }) => ({ title, kind, tags }))).toEqual([
      { title: "Compounding", kind: "idea", tags: [] },
      { title: "Small habits", kind: "quote", tags: ["added", "habits", "Writing"] },
      { title: "Compounding", kind: "idea", tags: ["area/money"] },
      { title: 'Made "here": yes', kind: "question", tags: [] },
      { title: 'Made "here": yes', kind: "story", tags: ["Writing"] },
    ]);
    const titleOf = new Map(exported.files.map((file) => [file.path, file.id]));
    const pairs = again.links.map(([a, b]) => [titleOf.get(a), titleOf.get(b)].sort().join("-")).sort();
    expect(pairs).toEqual(["c-h", "c-m", "h-x", "m-m2"]);
  });
});
