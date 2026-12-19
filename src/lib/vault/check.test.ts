import { describe, expect, it } from "vitest";

import { checkFolder, countLinks, looksLikePartOfAVault, narrowToVault } from "./check";
import type { VaultFile } from "./plan";

describe("checkFolder", () => {
  it("accepts a vault picked at its top", () => {
    expect(checkFolder(["Notes/.obsidian/app.json", "Notes/Welcome.md", "Notes/ideas/Deep work.md"])).toEqual({
      ok: true,
      picked: "Notes",
      vaultAtTop: true,
    });
  });

  it("accepts a folder of Markdown with no .obsidian folder, and says it is not a vault top", () => {
    expect(checkFolder(["Drafts/one.md", "Drafts/two.md"])).toEqual({ ok: true, picked: "Drafts", vaultAtTop: false });
  });

  it("names the vaults when the folder holds more than one", () => {
    expect(
      checkFolder([
        "Obsidian/Work/.obsidian/app.json",
        "Obsidian/Work/Plan.md",
        "Obsidian/Home/.obsidian/app.json",
        "Obsidian/Home/.obsidian/workspace.json",
        "Obsidian/Home/List.md",
      ]),
    ).toEqual({ ok: false, problem: "several vaults", picked: "Obsidian", vaults: ["Home", "Work"] });
  });

  it("names the vault inside when the folder sits above one vault", () => {
    expect(
      checkFolder(["Documents/taxes.pdf", "Documents/Writing/Notes/.obsidian/app.json", "Documents/Writing/Notes/a.md"]),
    ).toEqual({ ok: false, problem: "vault inside", picked: "Documents", vault: "Writing/Notes" });
  });

  it("keeps a vault picked at its top even when another vault sits inside it", () => {
    expect(checkFolder(["Notes/.obsidian/app.json", "Notes/a.md", "Notes/old/.obsidian/app.json"])).toMatchObject({
      ok: true,
      vaultAtTop: true,
    });
  });

  it("counts a vault inside another vault as part of it", () => {
    expect(checkFolder(["Docs/Notes/.obsidian/app.json", "Docs/Notes/a.md", "Docs/Notes/old/.obsidian/app.json"])).toEqual({
      ok: false,
      problem: "vault inside",
      picked: "Docs",
      vault: "Notes",
    });
  });

  it("ignores a vault inside a hidden folder such as the trash", () => {
    expect(checkFolder(["Drafts/one.md", "Drafts/.trash/old/.obsidian/app.json"])).toEqual({
      ok: true,
      picked: "Drafts",
      vaultAtTop: false,
    });
  });

  it("says how many files there were when none is a Markdown note", () => {
    expect(checkFolder(["Downloads/a.pdf", "Downloads/b.png", "Downloads/.hidden/c.md"])).toEqual({
      ok: false,
      problem: "no notes",
      picked: "Downloads",
      files: 3,
    });
  });

  it("works on a dropped folder, whose paths start with a slash", () => {
    expect(checkFolder(["/Notes/.obsidian/app.json", "/Notes/a.md"])).toMatchObject({ ok: true, picked: "Notes" });
  });

  it("has no name to give when the files share no folder", () => {
    expect(checkFolder(["a.md", "b.md"])).toEqual({ ok: true, picked: null, vaultAtTop: false });
  });
});

describe("narrowToVault", () => {
  const file = (path: string): VaultFile => ({ path, size: 0, text: async () => path, blob: async () => new Blob() });

  it("keeps only the vault's files, with paths as if the vault itself had been picked", () => {
    const files = [
      file("Documents/taxes.pdf"),
      file("Documents/Writing/Notes/.obsidian/app.json"),
      file("Documents/Writing/Notes/ideas/a.md"),
      file("Documents/Writing/Notesbook.md"),
    ];
    const narrowed = narrowToVault(files, "Writing/Notes");
    expect(narrowed.map((one) => one.path)).toEqual(["Notes/.obsidian/app.json", "Notes/ideas/a.md"]);
    expect(checkFolder(narrowed.map((one) => one.path))).toEqual({ ok: true, picked: "Notes", vaultAtTop: true });
  });

  it("reads a dropped folder's paths too", async () => {
    const [only] = narrowToVault([file("/Obsidian/Home/List.md"), file("/Obsidian/Work/Plan.md")], "Home");
    expect(only.path).toBe("Home/List.md");
    expect(await only.text()).toBe("/Obsidian/Home/List.md");
  });
});

describe("countLinks", () => {
  it("counts each target once per note, found or not, however it is written", () => {
    expect(countLinks([{ links: ["B", "b", "Missing"] }, { links: ["A"] }, { links: [] }])).toBe(3);
  });
});

describe("looksLikePartOfAVault", () => {
  it("flags a folder with no .obsidian whose links mostly point outside it", () => {
    expect(looksLikePartOfAVault({ vaultAtTop: false, links: 4, missing: 3 })).toBe(true);
  });

  it("allows a few links to notes not written yet", () => {
    expect(looksLikePartOfAVault({ vaultAtTop: false, links: 20, missing: 2 })).toBe(false);
  });

  it("needs a third of the links to be missing", () => {
    expect(looksLikePartOfAVault({ vaultAtTop: false, links: 10, missing: 3 })).toBe(false);
    expect(looksLikePartOfAVault({ vaultAtTop: false, links: 9, missing: 3 })).toBe(true);
  });

  it("never flags a vault picked at its top", () => {
    expect(looksLikePartOfAVault({ vaultAtTop: true, links: 30, missing: 30 })).toBe(false);
  });
});
