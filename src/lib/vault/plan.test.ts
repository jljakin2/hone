import { describe, expect, it } from "vitest";

import { planImport, readVault, resolver, stripCommonRoot, type VaultFile } from "./plan";

function files(contents: Record<string, string>): VaultFile[] {
  return Object.entries(contents).map(([path, text]) => ({
    path,
    size: new TextEncoder().encode(text).length,
    text: async () => text,
    blob: async () => new Blob([text]),
  }));
}

/** A file of this many bytes, as the picker hands it over: its size known before anything is read. */
function sized(path: string, bytes: number): VaultFile {
  return { path, size: bytes, text: async () => "", blob: async () => new Blob([new Uint8Array(bytes)]) };
}

const nothingHere = { paths: [], tags: [], files: [] };

describe("stripCommonRoot", () => {
  it("drops the picked folder's own name when every file sits in it", () => {
    expect(stripCommonRoot(["Vault/a.md", "Vault/ideas/b.md"])).toEqual(["a.md", "ideas/b.md"]);
    expect(stripCommonRoot(["One/a.md", "Two/b.md"])).toEqual(["One/a.md", "Two/b.md"]);
    expect(stripCommonRoot(["a.md"])).toEqual(["a.md"]);
    expect(stripCommonRoot(["/Vault/a.md"])).toEqual(["a.md"]);
  });
});

describe("resolver", () => {
  it("finds a note with or without its .md, and any other file only by its whole name", () => {
    const notes = resolver([{ path: "ideas/A.md" }, { path: "a.png.md" }]);
    expect(notes("x.md", "A")).toBe("ideas/A.md");
    expect(notes("x.md", "a.png")).toBe("a.png.md");
    const files = resolver([{ path: "ideas/A.md" }, { path: "img/a.png" }], { notes: false });
    expect(files("x.md", "A")).toBeNull();
    expect(files("x.md", "a.png")).toBe("img/a.png");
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
    expect(vault.files.map((file) => file.path)).toEqual(["ideas/pic.PNG"]);
    expect(vault.skipped).toEqual([
      { path: ".obsidian/", reason: "Hidden folder, 2 files." },
      { path: "Big.md", reason: "Longer than 500,000 characters." },
      { path: "data.csv", reason: "Not a Markdown note." },
      { path: "ideas/.DS_Store", reason: "Hidden file." },
      { path: "Tagged.md", reason: `Tag #${"t".repeat(61)} is over 60 characters, so it was left off.` },
    ]);
  });

  it("says when a file cannot be read", async () => {
    const vault = await readVault([
      {
        ...sized("broken.md", 1),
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

describe("readVault, for images", () => {
  it("keeps every image Hone shows, embedded or not, with its size, and lists every other kind with why", async () => {
    const vault = await readVault([
      sized("V/a.jpg", 10),
      sized("V/b.JPEG", 20),
      sized("V/c.png", 30),
      sized("V/d.webp", 40),
      sized("V/e.gif", 50),
      sized("V/f.avif", 60),
      sized("V/photo.heic", 1),
      sized("V/scan.tiff", 1),
      sized("V/old.bmp", 1),
      sized("V/logo.svg", 1),
      sized("V/paper.pdf", 1),
      sized("V/voice.m4a", 1),
      sized("V/clip.mp4", 1),
      sized("V/clip.mov", 1),
      sized("V/big.png", 20 * 1024 * 1024 + 1),
      sized("V/edge.png", 20 * 1024 * 1024),
    ]);

    expect(vault.files.map((file) => [file.path, file.size])).toEqual([
      ["a.jpg", 10],
      ["b.JPEG", 20],
      ["c.png", 30],
      ["d.webp", 40],
      ["e.gif", 50],
      ["edge.png", 20 * 1024 * 1024],
      ["f.avif", 60],
    ]);
    expect(vault.skipped).toEqual([
      { path: "big.png", reason: "Larger than 20 MB (21.0 MB)." },
      { path: "clip.mov", reason: "Video. Videos don’t come in yet." },
      { path: "clip.mp4", reason: "Video. Videos don’t come in yet." },
      { path: "logo.svg", reason: "SVG image. Hone doesn’t show this kind of image yet." },
      { path: "old.bmp", reason: "BMP image. Hone doesn’t show this kind of image yet." },
      { path: "paper.pdf", reason: "PDF. Hone doesn’t show PDFs yet." },
      { path: "photo.heic", reason: "HEIC image. Hone doesn’t show this kind of image yet." },
      { path: "scan.tiff", reason: "TIFF image. Hone doesn’t show this kind of image yet." },
      { path: "voice.m4a", reason: "Audio. Hone doesn’t play audio yet." },
    ]);
  });

  it("brings in one of two images whose paths differ only in case, and lists the other", async () => {
    const vault = await readVault([sized("V/img/Pic.png", 1), sized("V/img/pic.png", 2)]);
    expect(vault.files.map((file) => file.path)).toEqual(["img/Pic.png"]);
    expect(vault.skipped).toEqual([
      { path: "img/pic.png", reason: "Another file’s path differs from this one only in case." },
    ]);
  });
});

describe("planImport", () => {
  it("counts the images to send and their total size, and leaves an image already here alone, whatever its case", async () => {
    const vault = await readVault([sized("V/a.png", 1500), sized("V/b.jpg", 2500), sized("V/c.gif", 7)]);
    const plan = planImport(vault, { ...nothingHere, files: ["C.GIF"] });

    expect(plan.files.map((file) => file.path)).toEqual(["a.png", "b.jpg"]);
    expect(plan.fileBytes).toBe(4000);
    expect(plan.filesAlreadyHere).toBe(1);
  });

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
    expect(plan.skipped).toEqual([]);
    expect(plan.files.map((file) => file.path)).toEqual(["ideas/diagram.png"]);
  });

  it("brings in only what is not here yet, and never touches a note that is", async () => {
    const vault = await readVault(files(sample));
    const plan = planImport(vault, {
      paths: ["Habits.md", "Welcome.md", "ideas/Compounding.md"],
      tags: ["HABITS", "start", "growth", "writing", "area/money"],
      files: [],
    });

    expect(plan.notes.map((note) => note.path)).toEqual(["ideas/Deep work.md"]);
    expect(plan.alreadyHere).toBe(3);
    expect(plan.newTags).toEqual([]);
    // Links between two notes already here are left as the writer left them.
    expect(plan.links).toEqual([
      ["Habits.md", "ideas/Deep work.md"],
      ["ideas/Deep work.md", "Welcome.md"],
    ]);

    const again = planImport(vault, { paths: vault.notes.map((note) => note.path), tags: [], files: [] });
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
