import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { embedsMax, embedsOnOpen, embedTargetsIn, isImagePath, parseEmbedRequest, readImageLink, readWikiEmbed, signEmbeds } from "./embeds";

describe("reading an embed", () => {
  it("reads a wikilink embed's file, its width and its words", () => {
    expect(readWikiEmbed("diagram.png")).toEqual({ target: "diagram.png", width: null, alt: null });
    expect(readWikiEmbed("img/diagram.png|300")).toEqual({ target: "img/diagram.png", width: 300, alt: null });
    expect(readWikiEmbed("diagram.png|300x200")).toEqual({ target: "diagram.png", width: 300, alt: null });
    expect(readWikiEmbed(" Photo One.JPG | A cat ")).toEqual({ target: "Photo One.JPG", width: null, alt: "A cat" });
    expect(readWikiEmbed("diagram.png#part|120")).toEqual({ target: "diagram.png", width: 120, alt: null });
  });

  it("leaves a note, a video, a PDF and an empty target alone", () => {
    expect(readWikiEmbed("Other note")).toBeNull();
    expect(readWikiEmbed("clip.mp4")).toBeNull();
    expect(readWikiEmbed("paper.pdf")).toBeNull();
    expect(readWikiEmbed("|300")).toBeNull();
  });

  it("reads a Markdown image's path, spaces written as %20 or inside <>, and a width after its words", () => {
    expect(readImageLink("", "img/a%20b.png")).toEqual({ target: "img/a b.png", width: null, alt: null });
    expect(readImageLink("A chart", "<img/a b.png>")).toEqual({ target: "img/a b.png", width: null, alt: "A chart" });
    expect(readImageLink("A chart|250", "./a.webp")).toEqual({ target: "./a.webp", width: 250, alt: "A chart" });
    expect(readImageLink("", "a.png?v=2")).toEqual({ target: "a.png", width: null, alt: null });
    expect(readImageLink("", "bad%zz.png")).toEqual({ target: "bad%zz.png", width: null, alt: null });
  });

  it("leaves a remote image, a data address and anything that is not an image as text", () => {
    expect(readImageLink("", "https://example.com/a.png")).toBeNull();
    expect(readImageLink("", "data:image/png;base64,AAAA")).toBeNull();
    expect(readImageLink("", "notes/a.md")).toBeNull();
    expect(readImageLink("", "<>")).toBeNull();
  });

  it("knows an image by its name, kept by Hone or not", () => {
    expect(isImagePath("a.PNG")).toBe(true);
    expect(isImagePath("a.heic")).toBe(true);
    expect(isImagePath("a.mov")).toBe(false);
    expect(isImagePath("a")).toBe(false);
  });
});

describe("parseEmbedRequest", () => {
  it("takes a note's vault path or none, and its embeds' targets, once each", () => {
    expect(parseEmbedRequest("ideas/A.md", ["a.png", "a.png", "b.png"])).toEqual({
      notePath: "ideas/A.md",
      targets: ["a.png", "b.png"],
    });
    expect(parseEmbedRequest(null, ["a.png"])).toEqual({ notePath: null, targets: ["a.png"] });
  });

  it("refuses what the page would never send", () => {
    expect(parseEmbedRequest(3, ["a.png"])).toBeNull();
    expect(parseEmbedRequest(null, "a.png")).toBeNull();
    expect(parseEmbedRequest(null, [4])).toBeNull();
    expect(parseEmbedRequest(null, [""])).toBeNull();
    expect(parseEmbedRequest(null, ["x".repeat(1001)])).toBeNull();
    expect(parseEmbedRequest("x".repeat(1001), ["a.png"])).toBeNull();
    expect(parseEmbedRequest(null, Array.from({ length: embedsMax + 1 }, (_, i) => `${i}.png`))).toBeNull();
  });
});

const row = (id: string, path: string, width: number | null = 800, height: number | null = 600) => ({
  id,
  source_path: path,
  storage_path: `w1/${id}.png`,
  width,
  height,
});

describe("signEmbeds", () => {
  it("finds each file as Obsidian does, beside the note, then from the top, then the shortest path ending in it", async () => {
    const fake = fakeSupabase({
      vault_files: {
        data: [
          row("beside", "ideas/a.png"),
          row("top", "b.png"),
          row("deep", "x/y/b.png"),
          row("short", "z/c.png"),
          row("long", "z/q/c.png", null, null),
        ],
      },
      "storage:vault-files": {
        data: ["beside", "top", "short"].map((id) => ({ path: `w1/${id}.png`, signedUrl: `https://signed/${id}` })),
      },
    });

    const files = await signEmbeds(fake.client, "w1", "ideas/Note.md", ["A.png", "b.png", "c.png", "gone.png"]);

    expect(files).toEqual([
      { target: "A.png", id: "beside", url: "https://signed/beside", width: 800, height: 600 },
      { target: "b.png", id: "top", url: "https://signed/top", width: 800, height: 600 },
      { target: "c.png", id: "short", url: "https://signed/short", width: 800, height: 600 },
    ]);
    expect(fake.callsTo("vault_files", "eq")[0].args).toEqual(["workspace_id", "w1"]);
    expect(fake.callsTo("vault_files", "in")[0].args).toEqual(["name_key", ["a.png", "b.png", "c.png", "gone.png"]]);
    expect(fake.callsTo("storage:vault-files", "createSignedUrls")[0].args).toEqual([
      ["w1/beside.png", "w1/top.png", "w1/short.png"],
      3600,
    ]);
  });

  it("finds a capture's files from the top of the vault", async () => {
    const fake = fakeSupabase({
      vault_files: { data: [row("top", "a.png"), row("nested", "ideas/a.png")] },
      "storage:vault-files": { data: [{ path: "w1/top.png", signedUrl: "https://signed/top" }] },
    });
    expect((await signEmbeds(fake.client, "w1", null, ["a.png"])).map((file) => file.id)).toEqual(["top"]);
  });

  it("gives a second account no address for the first account's file: it signs only rows its own reading returns", async () => {
    // Row-level security returns no rows of another workspace (e2e R16).
    const fake = fakeSupabase({ vault_files: { data: [] } });
    expect(await signEmbeds(fake.client, "w2", null, ["diagram.png", "../w1/x.png"])).toEqual([]);
    expect(fake.callsTo("storage:vault-files")).toEqual([]);
  });

  it("fails rather than say a file Storage would not sign is missing", async () => {
    const fake = fakeSupabase({
      vault_files: { data: [row("a", "a.png")] },
      "storage:vault-files": { data: [{ path: "w1/a.png", signedUrl: null, error: "Not found" }] },
    });
    await expect(signEmbeds(fake.client, "w1", null, ["a.png"])).rejects.toThrow("did not sign");
  });

  it("passes on a failed read or signing", async () => {
    await expect(signEmbeds(fakeSupabase({ vault_files: { error: new Error("down") } }).client, "w1", null, ["a.png"])).rejects.toThrow(
      "down",
    );
    const signing = fakeSupabase({
      vault_files: { data: [row("a", "a.png")] },
      "storage:vault-files": { error: new Error("no") },
    });
    await expect(signEmbeds(signing.client, "w1", null, ["a.png"])).rejects.toThrow("no");
  });

  it("asks nothing for no targets", async () => {
    const fake = fakeSupabase();
    expect(await signEmbeds(fake.client, "w1", null, [])).toEqual([]);
    expect(fake.calls).toEqual([]);
  });
});

describe("embedTargetsIn", () => {
  it("lists each image a note's text embeds, once, as the editor reads them", () => {
    const body = "![[a.png|300]] ![A](<b c.png>) ![](d%20e.webp \"t\")\n![[a.png]] ![[Note]] ![](https://x.com/f.png) ![](g.mp4)";
    expect(embedTargetsIn(body)).toEqual(["a.png", "b c.png", "d e.webp"]);
    expect(embedTargetsIn("No images.")).toEqual([]);
  });
});

describe("embedsOnOpen", () => {
  it("signs what a note embeds as it opens, a batch at a time, with every target asked and when", async () => {
    const names = Array.from({ length: embedsMax + 1 }, (_, i) => `${i}.png`);
    const fake = fakeSupabase({
      vault_files: [{ data: [row("one", "1.png")] }, { data: [] }],
      "storage:vault-files": { data: [{ path: "w1/one.png", signedUrl: "https://signed/one" }] },
    });
    const opened = await embedsOnOpen(fake.client, "w1", "Note.md", names.map((name) => `![[${name}]]`).join(" "));
    expect(opened?.targets).toEqual(names);
    expect(opened?.files.map((one) => one.id)).toEqual(["one"]);
    expect(opened?.signedAt).toBeGreaterThan(0);
    expect(fake.callsTo("vault_files", "in").map((call) => (call.args[1] as string[]).length)).toEqual([embedsMax, 1]);
  });

  it("asks nothing for a note with no images, and gives nothing when the lookup fails, so the page still opens", async () => {
    const quiet = fakeSupabase();
    expect(await embedsOnOpen(quiet.client, "w1", null, "Words.")).toBeNull();
    expect(quiet.calls).toEqual([]);
    expect(await embedsOnOpen(fakeSupabase({ vault_files: { error: new Error("down") } }).client, "w1", null, "![[a.png]]")).toBeNull();
  });
});
