import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

let fake = fakeSupabase();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fake.client }));

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

const { exportFiles, exportLinks, exportNotes, exportTags, getImportState, importFiles, importLinks, importNotes, resolveEmbeds } =
  await import("./actions");
const { storagePathFor } = await import("./files");
const { exportPageSize } = await import("./export");

const workspace = { data: { id: "w1" } };
const row = { path: "a.md", title: "A", body: "Text [[B]]", kind: "idea", tags: ["t"], frontmatter: null };

beforeEach(() => {
  revalidatePath.mockClear();
});

describe("every vault action", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(getImportState()).rejects.toThrow("redirect /sign-in");
    await expect(importNotes([row])).rejects.toThrow("redirect /sign-in");
    await expect(importLinks([["a.md", "b.md"]])).rejects.toThrow("redirect /sign-in");
    await expect(exportNotes(null)).rejects.toThrow("redirect /sign-in");
    await expect(exportLinks()).rejects.toThrow("redirect /sign-in");
    await expect(exportTags()).rejects.toThrow("redirect /sign-in");
    await expect(importFiles([])).rejects.toThrow("redirect /sign-in");
    await expect(exportFiles(null)).rejects.toThrow("redirect /sign-in");
    await expect(resolveEmbeds(null, ["a.png"])).rejects.toThrow("redirect /sign-in");
  });
});

describe("resolveEmbeds", () => {
  it("signs the embedded images found in the writer's own workspace", async () => {
    fake = fakeSupabase({
      workspaces: workspace,
      vault_files: { data: [{ id: "f1", source_path: "img/a.png", storage_path: "w1/a.png", width: 4, height: 3 }] },
      "storage:vault-files": { data: [{ path: "w1/a.png", signedUrl: "https://signed/a" }] },
    });
    expect(await resolveEmbeds("Note.md", ["a.png", "a.png"])).toEqual({
      files: [{ target: "a.png", id: "f1", url: "https://signed/a", width: 4, height: 3 }],
    });
    expect(fake.callsTo("vault_files", "eq")[0].args).toEqual(["workspace_id", "w1"]);
  });

  it("asks nothing for a request the page would never send, or for no targets", async () => {
    fake = fakeSupabase({ workspaces: workspace });
    expect(await resolveEmbeds(null, "a.png" as unknown as string[])).toEqual({ files: [] });
    expect(await resolveEmbeds(null, [])).toEqual({ files: [] });
    expect(fake.callsTo("vault_files")).toEqual([]);
  });
});

describe("getImportState", () => {
  it("reads every imported path and tag in the workspace, a page at a time", async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ source_path: `${i}.md` }));
    fake = fakeSupabase({
      workspaces: workspace,
      notes: [{ data: page }, { data: [{ source_path: "last.md" }] }],
      tags: { data: [{ name: "Habits" }] },
      vault_files: { data: [{ source_path: "img/a.png" }] },
    });

    const state = await getImportState();
    expect(state.workspace).toBe("w1");
    expect(state.files).toEqual(["img/a.png"]);
    expect(fake.callsTo("vault_files", "eq")[0].args).toEqual(["workspace_id", "w1"]);
    expect(state.paths).toHaveLength(1001);
    expect(state.paths.at(-1)).toBe("last.md");
    expect(state.tags).toEqual(["Habits"]);
    expect(fake.callsTo("notes", "range").map((call) => call.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(fake.callsTo("notes", "eq")[0].args).toEqual(["workspace_id", "w1"]);
  });

  it("passes on a failed read", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: { error: new Error("down") } });
    await expect(getImportState()).rejects.toThrow("down");
  });
});

describe("importNotes", () => {
  it("adds a checked batch to the writer's workspace and says how many notes and tags were added", async () => {
    fake = fakeSupabase({ workspaces: workspace, import_vault_notes: { data: { notes: 1, tags: 1 } } });

    expect(await importNotes([row])).toEqual({ notes: 1, tags: 1 });
    expect(fake.callsTo("import_vault_notes", "rpc")[0].args[0]).toEqual({ p_workspace_id: "w1", p_notes: [row] });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("refuses a batch it cannot trust, and says when saving fails", async () => {
    fake = fakeSupabase({ workspaces: workspace, import_vault_notes: { error: { code: "500" } } });
    expect(await importNotes([{ ...row, kind: "essay" }])).toEqual({ error: "Those notes could not be read." });
    expect(fake.callsTo("import_vault_notes")).toEqual([]);

    expect(await importNotes([row])).toEqual({ error: "That didn't save. Try again." });
  });
});

describe("importLinks", () => {
  it("links pairs of imported notes by path", async () => {
    fake = fakeSupabase({ workspaces: workspace, import_vault_links: { data: 2 } });

    expect(await importLinks([["a.md", "b.md"]])).toEqual({ links: 2 });
    expect(fake.callsTo("import_vault_links", "rpc")[0].args[0]).toEqual({
      p_workspace_id: "w1",
      p_links: [["a.md", "b.md"]],
    });
  });

  it("refuses pairs it cannot trust, and says when saving fails", async () => {
    fake = fakeSupabase({ workspaces: workspace, import_vault_links: { error: { code: "500" } } });
    expect(await importLinks([["a.md"]])).toEqual({ error: "Those links could not be read." });
    expect(await importLinks([["a.md", "b.md"]])).toEqual({ error: "That didn't save. Try again." });
  });
});

describe("importFiles", () => {
  const ws = "00000000-0000-4000-8000-000000000001";
  const fileRow = async () => ({
    path: "img/a.png",
    storagePath: await storagePathFor(ws, "img/a.png", "image/png"),
    type: "image/png",
    bytes: 10,
    width: 1,
    height: 1,
  });

  it("records a checked batch of files already sent, in the writer's workspace", async () => {
    fake = fakeSupabase({ workspaces: { data: { id: ws } }, import_vault_files: { data: 1 } });
    const rows = [await fileRow()];
    expect(await importFiles(rows)).toEqual({ files: 1 });
    expect(fake.callsTo("import_vault_files", "rpc")[0].args[0]).toEqual({ p_workspace_id: ws, p_files: rows });
  });

  it("refuses a file kept in another workspace's folder, and says when saving fails", async () => {
    fake = fakeSupabase({ workspaces: { data: { id: "00000000-0000-4000-8000-000000000002" } }, import_vault_files: { error: { code: "500" } } });
    expect(await importFiles([await fileRow()])).toEqual({ error: "Those files could not be read." });
    expect(fake.callsTo("import_vault_files")).toEqual([]);

    fake = fakeSupabase({ workspaces: { data: { id: ws } }, import_vault_files: { error: { code: "500" } } });
    expect(await importFiles([await fileRow()])).toEqual({ error: "That didn't save. Try again." });
  });
});

describe("exportFiles", () => {
  it("reads a page of vault images with their paths, signed, and one that could not be signed without an address", async () => {
    fake = fakeSupabase({
      workspaces: workspace,
      vault_files: {
        data: [
          { id: "f1", source_path: "img/a.png", storage_path: "w1/aa.png" },
          { id: "f2", source_path: "b.gif", storage_path: "w1/bb.gif" },
        ],
      },
      "storage:vault-files": {
        data: [
          { path: "w1/aa.png", signedUrl: "https://files.test/aa" },
          { path: "w1/bb.gif", signedUrl: null },
        ],
      },
    });

    expect(await exportFiles(null)).toEqual({
      files: [
        { path: "img/a.png", url: "https://files.test/aa" },
        { path: "b.gif", url: null },
      ],
      last: null,
    });
    expect(fake.callsTo("vault_files", "eq")[0].args).toEqual(["workspace_id", "w1"]);
    expect(await exportFiles("1 or 1=1")).toEqual({ files: [], last: null });
  });
});

describe("exportNotes", () => {
  const stored = {
    id: "00000000-0000-4000-8000-000000000001",
    title: "Small habits",
    body: "Text",
    kind: "quote",
    in_inbox: false,
    source: "A book",
    source_path: "Habits.md",
    frontmatter: "kind: quote",
    created_at: "2026-12-15T00:00:00Z",
    note_tags: [{ tags: { name: "writing" } }, { tags: null }, { tags: { name: "Habits" } }],
    note_images: [],
  };
  const after = "00000000-0000-4000-8000-000000000000";

  it("reads one page of the workspace's notes after the last one read, with their tags", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: { data: [stored, { ...stored, id: "n2", kind: null }] } });

    expect(await exportNotes(after)).toEqual({
      notes: [
        {
          id: stored.id,
          title: "Small habits",
          body: "Text",
          kind: "quote",
          inInbox: false,
          source: "A book",
          sourcePath: "Habits.md",
          frontmatter: "kind: quote",
          createdAt: "2026-12-15T00:00:00Z",
          tags: ["Habits", "writing"],
          images: [],
        },
        expect.objectContaining({ id: "n2", kind: null }),
      ],
      last: null,
    });
    expect(fake.callsTo("notes", "eq")[0].args).toEqual(["workspace_id", "w1"]);
    expect(fake.callsTo("notes", "gt")[0].args).toEqual(["id", after]);
    expect(fake.callsTo("notes", "order")[0].args).toEqual(["id"]);
    expect(fake.callsTo("notes", "limit")[0].args).toEqual([exportPageSize]);
  });

  it("names the last note when there may be another page, and reads no page it cannot trust", async () => {
    const full = Array.from({ length: exportPageSize }, (_, i) => ({ ...stored, id: `n${i}` }));
    fake = fakeSupabase({ workspaces: workspace, notes: { data: full } });
    expect((await exportNotes(null)).last).toBe(`n${exportPageSize - 1}`);
    expect(fake.callsTo("notes", "gt")).toEqual([]);

    expect(await exportNotes("1 or 1=1")).toEqual({ notes: [], last: null });
  });

  it("names a capture with no title by its first line, and signs its images in the order they were added", async () => {
    const capture = {
      ...stored,
      title: "",
      body: "Seen by the river\nand more",
      in_inbox: true,
      note_images: [
        { storage_path: "w1/n1/b2.webp", created_at: "2026-12-15T00:00:02Z" },
        { storage_path: "w1/n1/a1.png", created_at: "2026-12-15T00:00:01Z" },
        { storage_path: "w1/n1/gone.png", created_at: "2026-12-15T00:00:03Z" },
      ],
    };
    fake = fakeSupabase({
      workspaces: workspace,
      notes: { data: [capture] },
      "storage:note-images": {
        data: [
          { path: "w1/n1/a1.png", signedUrl: "https://files.test/a1" },
          { path: "w1/n1/b2.webp", signedUrl: "https://files.test/b2" },
          { path: "w1/n1/gone.png", signedUrl: null },
        ],
      },
    });

    const [read] = (await exportNotes(null)).notes;
    expect(read.title).toBe("Seen by the river");
    expect(read.images).toEqual([
      { name: "a1.png", url: "https://files.test/a1" },
      { name: "b2.webp", url: "https://files.test/b2" },
    ]);
  });

  it("passes on a failed read", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: { error: new Error("down") } });
    await expect(exportNotes(null)).rejects.toThrow("down");
    fake = fakeSupabase({
      workspaces: workspace,
      notes: { data: [{ ...stored, note_images: [{ storage_path: "w1/n1/a.png", created_at: "x" }] }] },
      "storage:note-images": { error: new Error("no files") },
    });
    await expect(exportNotes(null)).rejects.toThrow("no files");
  });
});

describe("exportLinks", () => {
  it("reads every link in the workspace as pairs of note ids", async () => {
    fake = fakeSupabase({ workspaces: workspace, note_links: { data: [{ note_a: "a", note_b: "b" }] } });
    expect(await exportLinks()).toEqual([["a", "b"]]);
    expect(fake.callsTo("note_links", "eq")[0].args).toEqual(["workspace_id", "w1"]);
  });
});

describe("exportTags", () => {
  it("reads every tag name in the workspace", async () => {
    fake = fakeSupabase({ workspaces: workspace, tags: { data: [{ name: "alpha" }, { name: "keys" }] } });
    expect(await exportTags()).toEqual(["alpha", "keys"]);
    expect(fake.callsTo("tags", "eq")[0].args).toEqual(["workspace_id", "w1"]);
  });
});
