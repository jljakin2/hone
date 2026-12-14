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

const {
  addTag,
  captureNote,
  createNote,
  createTag,
  deleteNote,
  findNotesToLink,
  linkNotes,
  removeTag,
  unlinkNotes,
  updateNote,
} = await import("./actions");

const noteId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const tagId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const workspace = { data: { id: "w1" } };

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

beforeEach(() => {
  revalidatePath.mockClear();
});

describe("every action", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(captureNote({}, form({ title: "A thought" }))).rejects.toThrow("redirect /sign-in");
    await expect(removeTag(noteId, tagId)).rejects.toThrow("redirect /sign-in");
  });
});

describe("captureNote", () => {
  it("puts a one-line note in the inbox", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: {} });

    expect(await captureNote({}, form({ title: "  Ask Ana about the notebook " }))).toEqual({});
    expect(fake.callsTo("notes", "insert")[0].args[0]).toEqual({
      workspace_id: "w1",
      title: "Ask Ana about the notebook",
      in_inbox: true,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("asks for something to write, and says when saving fails", async () => {
    expect(await captureNote({}, form({ title: " " }))).toEqual({ error: "Write something first." });

    fake = fakeSupabase({ workspaces: workspace, notes: { error: { code: "500" } } });
    expect(await captureNote({}, form({ title: "x" }))).toEqual({ error: "That didn't save. Try again." });
  });

  it("keeps the title under 300 characters", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: {} });
    expect(await captureNote({}, form({ title: "a".repeat(301) }))).toEqual({
      error: "Keep the title under 300 characters.",
    });
    expect(fake.callsTo("notes", "insert")).toEqual([]);
  });

  it("passes on a missing workspace", async () => {
    fake = fakeSupabase({ workspaces: { error: new Error("no workspace") } });
    await expect(captureNote({}, form({ title: "x" }))).rejects.toThrow("no workspace");
  });
});

describe("createNote", () => {
  it("files a new note under Notecards and opens it", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: { data: { id: noteId } } });

    await expect(
      createNote({}, form({ title: "A quote", kind: "quote", source: "A talk", body: "Kept." })),
    ).rejects.toThrow(`redirect /notes/${noteId}`);
    expect(fake.callsTo("notes", "insert")[0].args[0]).toEqual({
      title: "A quote",
      kind: "quote",
      source: "A talk",
      body: "Kept.",
      workspace_id: "w1",
      in_inbox: false,
    });
  });

  it("needs a title and a kind", async () => {
    expect(await createNote({}, form({ title: "" }))).toEqual({ error: "Give the note a title." });
    expect(await createNote({}, form({ title: "A" }))).toEqual({ error: "Pick a kind." });
  });

  it("says when saving fails", async () => {
    fake = fakeSupabase({ workspaces: workspace, notes: { error: { code: "500" } } });
    expect(await createNote({}, form({ title: "A", kind: "idea" }))).toEqual({
      error: "That didn't save. Try again.",
    });
  });
});

describe("updateNote", () => {
  it("saves the note", async () => {
    fake = fakeSupabase({ notes: { data: [{ id: noteId }] } });

    expect(await updateNote(noteId, {}, form({ title: "New", kind: "idea", in_inbox: "false" }))).toEqual({
      saved: "saved",
    });
    expect(fake.callsTo("notes", "update")[0].args[0]).toMatchObject({
      title: "New",
      kind: "idea",
      in_inbox: false,
    });
    expect(fake.callsTo("notes", "eq")[0].args).toEqual(["id", noteId]);
  });

  it("keeps an inbox note in the inbox without a kind, and files it when asked", async () => {
    fake = fakeSupabase({ notes: { data: [{ id: noteId }] } });
    expect(await updateNote(noteId, {}, form({ title: "Later", in_inbox: "true" }))).toEqual({ saved: "saved" });
    expect(fake.callsTo("notes", "update")[0].args[0]).toMatchObject({ in_inbox: true, kind: null });

    expect(await updateNote(noteId, {}, form({ title: "Later", in_inbox: "true", intent: "file" }))).toEqual({
      error: "Pick a kind.",
    });
    expect(
      await updateNote(noteId, {}, form({ title: "Later", kind: "story", in_inbox: "true", intent: "file" })),
    ).toEqual({ saved: "filed" });
    expect(fake.callsTo("notes", "update")[1].args[0]).toMatchObject({ in_inbox: false, kind: "story" });
  });

  it("refuses a bad id or form, and says when nothing was saved", async () => {
    expect(await updateNote("nope", {}, form({ title: "x" }))).toEqual({ error: "That didn't save. Try again." });
    expect(await updateNote(noteId, {}, form({ title: "" }))).toEqual({ error: "Give the note a title." });

    fake = fakeSupabase({ notes: { data: [] } });
    expect(await updateNote(noteId, {}, form({ title: "x", kind: "idea" }))).toEqual({
      error: "That didn't save. Try again.",
    });
  });
});

describe("deleteNote", () => {
  it("deletes the note and goes back to its section", async () => {
    fake = fakeSupabase({ notes: {} });
    await expect(deleteNote(noteId, "/inbox")).rejects.toThrow("redirect /inbox");
    expect(fake.callsTo("notes", "delete")).toHaveLength(1);
  });

  it("only goes back to a section", async () => {
    fake = fakeSupabase({ notes: {} });
    const elsewhere = "https://elsewhere.example" as "/inbox";
    await expect(deleteNote(noteId, elsewhere)).rejects.toThrow("redirect /notecards");
  });

  it("refuses a bad id and passes on errors", async () => {
    await expect(deleteNote("nope", "/notecards")).rejects.toThrow("Not a note id.");
    fake = fakeSupabase({ notes: { error: new Error("down") } });
    await expect(deleteNote(noteId, "/notecards")).rejects.toThrow("down");
  });
});

describe("tags", () => {
  it("adds one of the writer's tags to a note in the note's workspace", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_tags: {} });

    expect(await addTag(noteId, tagId)).toEqual({});
    expect(fake.callsTo("note_tags", "insert")[0].args[0]).toEqual({
      note_id: noteId,
      tag_id: tagId,
      workspace_id: "w1",
    });
  });

  it("treats adding a tag the note already has as done", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_tags: { error: { code: "23505" } } });
    expect(await addTag(noteId, tagId)).toEqual({});

    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_tags: { error: { code: "42501" } } });
    expect(await addTag(noteId, tagId)).toEqual({ error: "That didn't save. Try again." });

    fake = fakeSupabase({ notes: { error: { code: "PGRST116" } } });
    expect(await addTag(noteId, tagId)).toEqual({ error: "That didn't save. Try again." });

    expect(await addTag("nope", tagId)).toEqual({ error: "That didn't save. Try again." });
  });

  it("makes a new tag and puts it on the note", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: [{ data: [] }, { data: { id: tagId, name: "Thinking" } }],
      note_tags: {},
    });

    expect(await createTag(noteId, "  Thinking ")).toEqual({ tag: { id: tagId, name: "Thinking" } });
    expect(fake.callsTo("tags", "insert")[0].args[0]).toEqual({ workspace_id: "w1", name: "Thinking" });
    expect(fake.callsTo("note_tags", "insert")[0].args[0]).toMatchObject({ tag_id: tagId });
  });

  it("uses the existing tag when the name matches in any case", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: { data: [{ id: tagId, name: "thinking" }] },
      note_tags: {},
    });

    expect(await createTag(noteId, "Thinking")).toEqual({ tag: { id: tagId, name: "thinking" } });
    expect(fake.callsTo("tags", "insert")).toEqual([]);
    expect(fake.callsTo("tags", "ilike")[0].args).toEqual(["name", "Thinking"]);
  });

  it("escapes wildcards in the name it looks up", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, tags: { data: [{ id: tagId, name: "50%" }] } });
    await createTag(noteId, "50%_");
    expect(fake.callsTo("tags", "ilike")[0].args).toEqual(["name", "50\\%\\_"]);
  });

  it("does not treat * in a name as a wildcard", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: [{ data: [{ id: "t-ab", name: "ab" }] }, { data: { id: tagId, name: "a*" } }],
      note_tags: {},
    });
    expect(await createTag(noteId, "a*")).toEqual({ tag: { id: tagId, name: "a*" } });
    expect(fake.callsTo("tags", "insert")[0].args[0]).toEqual({ workspace_id: "w1", name: "a*" });
  });

  it("uses the tag another tab made a moment earlier", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: [{ data: [] }, { error: { code: "23505" } }, { data: [{ id: tagId, name: "Thinking" }] }],
      note_tags: {},
    });
    expect(await createTag(noteId, "thinking")).toEqual({ tag: { id: tagId, name: "Thinking" } });
    expect(fake.callsTo("note_tags", "insert")[0].args[0]).toMatchObject({ tag_id: tagId });
  });

  it("says when a tag cannot be made", async () => {
    expect(await createTag(noteId, "  ")).toEqual({ error: "Tags need a name under 60 characters." });

    fake = fakeSupabase({ notes: { error: { code: "PGRST116" } } });
    expect(await createTag(noteId, "x")).toEqual({ error: "That didn't save. Try again." });

    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, tags: { error: { code: "500" } } });
    expect(await createTag(noteId, "x")).toEqual({ error: "That didn't save. Try again." });

    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: [{ data: [] }, { error: { code: "500" } }],
    });
    expect(await createTag(noteId, "x")).toEqual({ error: "That didn't save. Try again." });

    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: [{ data: [] }, { data: { id: tagId, name: "x" } }],
      note_tags: { error: { code: "500" } },
    });
    expect(await createTag(noteId, "x")).toEqual({ error: "That didn't save. Try again." });

    fake = fakeSupabase({
      notes: { data: { workspace_id: "w1" } },
      tags: { data: [{ id: tagId, name: "x" }] },
      note_tags: { error: { code: "500" } },
    });
    expect(await createTag(noteId, "x")).toEqual({ error: "That didn't save. Try again." });
  });

  it("removes a tag from a note", async () => {
    fake = fakeSupabase({ note_tags: {} });
    expect(await removeTag(noteId, tagId)).toEqual({});
    expect(fake.callsTo("note_tags", "eq").map((call) => call.args)).toEqual([
      ["note_id", noteId],
      ["tag_id", tagId],
    ]);

    fake = fakeSupabase({ note_tags: { error: { code: "500" } } });
    expect(await removeTag(noteId, tagId)).toEqual({ error: "That didn't save. Try again." });
    expect(await removeTag(noteId, "nope")).toEqual({ error: "That didn't save. Try again." });
  });
});

// Two note ids, the first smaller than the second.
const low = "1a2b3c4d-0000-4000-8000-000000000001";
const high = "9a2b3c4d-0000-4000-8000-000000000002";

describe("linkNotes", () => {
  it("stores the pair once, smaller id first, in the note's workspace", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_links: {} });

    expect(await linkNotes(high, low)).toEqual({});
    expect(fake.callsTo("note_links", "insert")[0].args[0]).toEqual({ note_a: low, note_b: high, workspace_id: "w1" });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("treats a link that already exists as done", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_links: { error: { code: "23505" } } });
    expect(await linkNotes(low, high)).toEqual({});
  });

  it("refuses a note linked to itself, a bad id, a missing note and a failed save", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_links: {} });
    expect(await linkNotes(low, low.toUpperCase())).toEqual({ error: "That didn't save. Try again." });
    expect(await linkNotes(low, "nope")).toEqual({ error: "That didn't save. Try again." });
    expect(fake.calls).toEqual([]);

    fake = fakeSupabase({ notes: { error: { code: "PGRST116" } } });
    expect(await linkNotes(low, high)).toEqual({ error: "That didn't save. Try again." });

    fake = fakeSupabase({ notes: { data: { workspace_id: "w1" } }, note_links: { error: { code: "23503" } } });
    expect(await linkNotes(low, high)).toEqual({ error: "That didn't save. Try again." });
  });
});

describe("unlinkNotes", () => {
  it("removes the pair, whichever note it is removed from and however its ids are cased", async () => {
    fake = fakeSupabase({ note_links: {} });

    expect(await unlinkNotes(high, low.toUpperCase())).toEqual({});
    expect(fake.callsTo("note_links", "eq").map((call) => call.args)).toEqual([
      ["note_a", low],
      ["note_b", high],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("refuses a bad id and says when removing fails", async () => {
    expect(await unlinkNotes("nope", low)).toEqual({ error: "That didn't save. Try again." });
    fake = fakeSupabase({ note_links: { error: { code: "500" } } });
    expect(await unlinkNotes(low, high)).toEqual({ error: "That didn't save. Try again." });
  });
});

describe("findNotesToLink", () => {
  it("finds the writer's notes by title, leaving out this note and those already linked", async () => {
    fake = fakeSupabase({
      notes: { data: [{ id: "p2", title: "Paper cuts" }] },
      note_links: {
        data: [{ note_a: low, note_b: "p1", created_at: "", a: { id: low, title: "This" }, b: { id: "p1", title: "Paper" } }],
      },
    });

    expect(await findNotesToLink(low.toUpperCase(), "  pa%_*per ")).toEqual({ notes: [{ id: "p2", title: "Paper cuts" }] });
    expect(fake.callsTo("notes", "not")[0].args).toEqual(["id", "in", `(${low},p1)`]);
    expect(fake.callsTo("notes", "ilike")[0].args).toEqual(["title", "%pa\\%\\__per%"]);
    expect(fake.callsTo("notes", "limit")[0].args).toEqual([8]);
  });

  it("looks for nothing until something is typed", async () => {
    fake = fakeSupabase();
    expect(await findNotesToLink(low, "  ")).toEqual({ notes: [] });
    expect(await findNotesToLink("nope", "paper")).toEqual({ notes: [] });
    expect(fake.calls).toEqual([]);
  });

  it("passes on a failed search", async () => {
    fake = fakeSupabase({ notes: { error: new Error("down") }, note_links: { data: [] } });
    await expect(findNotesToLink(low, "paper")).rejects.toThrow("down");
  });
});
