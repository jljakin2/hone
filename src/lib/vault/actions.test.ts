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

const { getImportState, importLinks, importNotes } = await import("./actions");

const workspace = { data: { id: "w1" } };
const row = { path: "a.md", title: "A", body: "Text [[B]]", kind: "idea", tags: ["t"], frontmatter: null };

beforeEach(() => {
  revalidatePath.mockClear();
});

describe("every import action", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(getImportState()).rejects.toThrow("redirect /sign-in");
    await expect(importNotes([row])).rejects.toThrow("redirect /sign-in");
    await expect(importLinks([["a.md", "b.md"]])).rejects.toThrow("redirect /sign-in");
  });
});

describe("getImportState", () => {
  it("reads every imported path and tag in the workspace, a page at a time", async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ source_path: `${i}.md` }));
    fake = fakeSupabase({
      workspaces: workspace,
      notes: [{ data: page }, { data: [{ source_path: "last.md" }] }],
      tags: { data: [{ name: "Habits" }] },
    });

    const state = await getImportState();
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
