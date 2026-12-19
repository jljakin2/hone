import { describe, expect, it } from "vitest";

import { planImport, readVault, stripCommonRoot, type VaultFile } from "./plan";

function files(contents: Record<string, string>): VaultFile[] {
  return Object.entries(contents).map(([path, text]) => ({ path, text: async () => text }));
}

const nothingHere = { paths: [], tags: [] };

describe("stripCommonRoot", () => {
  it("drops the picked folder's own name when every file sits in it", () => {
    expect(stripCommonRoot(["Vault/a.md", "Vault/ideas/b.md"])).toEqual(["a.md", "ideas/b.md"]);
    expect(stripCommonRoot(["One/a.md", "Two/b.md"])).toEqual(["One/a.md", "Two/b.md"]);
    expect(stripCommonRoot(["a.md"])).toEqual(["a.md"]);
    expect(stripCommonRoot(["/Vault/a.md"])).toEqual(["a.md"]);
  });
});

describe("readVault", () => {
  it("reads Markdown files as notes and lists everything else with a reason", async () => {
    const vault = await readVault(
      files({
        "Vault/A.md": "One",
        "Vault/ideas/pic.PNG": "",
        "Vault/data.csv": "",
        "Vault/.obsidian/app.json": "{}",
        "Vault/.obsidian/plugins/x.js": "",
        "Vault/ideas/.DS_Store": "",
        "Vault/Big.md": "x".repeat(500_001),
        "Vault/Long.md": "x".repeat(500_000),
        "Vault/Tagged.md": `#${"t".repeat(61)}`,
      }),
    );

    expect(vault.notes.map((note) => note.path)).toEqual(["A.md", "Long.md", "Tagged.md"]);
    expect(vault.skipped).toEqual([
      { path: ".obsidian/", reason: "Hidden folder, 2 files." },
      { path: "Big.md", reason: "Longer than 500,000 characters." },
      { path: "data.csv", reason: "Not a Markdown note." },
      { path: "ideas/.DS_Store", reason: "Hidden file." },
      { path: "ideas/pic.PNG", reason: "Image. Images are not brought in yet." },
      { path: "Tagged.md", reason: `Tag #${"t".repeat(61)} is over 60 characters, so it was left off.` },
    ]);
  });

  it("says when a file cannot be read", async () => {
    const vault = await readVault([
      {
        path: "broken.md",
        text: async () => {
          throw new Error("gone");
        },
      },
    ]);
    expect(vault.skipped).toEqual([{ path: "broken.md", reason: "Could not be read." }]);
  });
});

const sample = {
  "Vault/Welcome.md": "#start [[Habits]] and [[Missing note]] and [[Missing Note]] and [[#Top]]",
  "Vault/Habits.md": "---\ntitle: Small habits\ntags: [habits, Writing]\nkind: quote\n---\n[[ideas/Compounding|c]] [[Habits]]",
  "Vault/ideas/Compounding.md": "---\ntags: growth, Habits\n---\n[[Habits#Why]] #area/money",
  "Vault/ideas/Deep work.md": "[a](../Habits.md) [[Welcome]] ![[diagram.png]] [[Gone]]",
  "Vault/ideas/diagram.png": "",
};

describe("planImport", () => {
  it("counts the notes, tags and links a vault will bring in", async () => {
    const plan = planImport(await readVault(files(sample)), nothingHere);

    expect(plan.notes.map((note) => note.title)).toEqual(["Small habits", "Compounding", "Deep work", "Welcome"]);
    expect(plan.alreadyHere).toBe(0);
    expect(plan.newTags).toEqual(["area/money", "growth", "habits", "start", "Writing"]);
    expect(plan.links).toEqual([
      ["Habits.md", "ideas/Compounding.md"],
      ["Habits.md", "ideas/Deep work.md"],
      ["Habits.md", "Welcome.md"],
      ["ideas/Deep work.md", "Welcome.md"],
    ]);
    expect(plan.unresolved).toEqual([
      { path: "ideas/Deep work.md", title: "Deep work", target: "Gone" },
      { path: "Welcome.md", title: "Welcome", target: "Missing note" },
    ]);
    expect(plan.skipped).toEqual([{ path: "ideas/diagram.png", reason: "Image. Images are not brought in yet." }]);
  });

  it("brings in only what is not here yet, and never touches a note that is", async () => {
    const vault = await readVault(files(sample));
    const plan = planImport(vault, {
      paths: ["Habits.md", "Welcome.md", "ideas/Compounding.md"],
      tags: ["HABITS", "start", "growth", "writing", "area/money"],
    });

    expect(plan.notes.map((note) => note.path)).toEqual(["ideas/Deep work.md"]);
    expect(plan.alreadyHere).toBe(3);
    expect(plan.newTags).toEqual([]);
    // Links between two notes already here are left as the writer left them.
    expect(plan.links).toEqual([
      ["Habits.md", "ideas/Deep work.md"],
      ["ideas/Deep work.md", "Welcome.md"],
    ]);

    const again = planImport(vault, { paths: vault.notes.map((note) => note.path), tags: [] });
    expect(again).toMatchObject({ notes: [], alreadyHere: 4, newTags: [], links: [] });
  });

  it("resolves links by vault path, by the linking note's folder, then by name, ignoring case", async () => {
    const vault = await readVault(
      files({
        "V/a/Note.md": "[[b/note]] [[./Sibling]] [x](/Top.md) [y](sibling.md) [[TOP]]",
        "V/a/Sibling.md": "[[../Top]] [z](../b/Note.md)",
        "V/b/Note.md": "",
        "V/c/deep/Note.md": "[[Note]]",
        "V/Top.md": "",
      }),
    );
    const plan = planImport(vault, nothingHere);

    expect(plan.links).toEqual([
      ["a/Note.md", "a/Sibling.md"],
      ["a/Note.md", "b/Note.md"],
      ["a/Note.md", "Top.md"],
      ["a/Sibling.md", "b/Note.md"],
      ["a/Sibling.md", "Top.md"],
    ]);
    // [[Note]] from c/deep/Note.md finds itself first, the shortest match, so it is no link.
    expect(plan.unresolved).toEqual([]);
  });
});
