import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { countInbox, getLinkedNotes, getLinksFrom, getNote, getNoteTitle, listNotes, listRecentNotes, listTags } from "./queries";

const row = {
  id: "n1",
  title: "The notebook on the train",
  kind: "story",
  created_at: "2026-12-08T10:00:00Z",
  tags: [{ tags: { id: "t2", name: "writing" } }, { tags: { id: "t1", name: "paper" } }, { tags: null }],
};

describe("listNotes", () => {
  it("lists a section's notes with their tags in name order", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [row] } });

    const notes = await listNotes(client, { section: "notecards" });

    expect(notes).toEqual([
      {
        id: "n1",
        title: "The notebook on the train",
        kind: "story",
        createdAt: "2026-12-08T10:00:00Z",
        tags: [
          { id: "t1", name: "paper" },
          { id: "t2", name: "writing" },
        ],
      },
    ]);
    expect(callsTo("notes", "eq")).toEqual([{ table: "notes", method: "eq", args: ["in_inbox", false] }]);
    expect(callsTo("notes", "textSearch")).toEqual([]);
  });

  it("filters by kind, by tag and by search words", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [{ ...row, kind: null }] } });

    const notes = await listNotes(client, { section: "inbox", kind: "story", tagId: "t1", search: "train" });

    expect(notes[0].kind).toBeNull();
    expect(String(callsTo("notes", "select")[0].args[0])).toContain("tagged:note_tags!inner(tag_id)");
    expect(callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["in_inbox", true],
      ["kind", "story"],
      ["tagged.tag_id", "t1"],
    ]);
    expect(callsTo("notes", "textSearch")[0].args).toEqual([
      "search",
      "train",
      { type: "websearch", config: "english" },
    ]);
  });

  it("takes only the newest when given a limit", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [] } });
    await listNotes(client, { section: "inbox", limit: 3 });
    expect(callsTo("notes", "limit")[0].args).toEqual([3]);
  });

  it("passes on a database error", async () => {
    const { client } = fakeSupabase({ notes: { error: new Error("down") } });
    await expect(listNotes(client, { section: "inbox" })).rejects.toThrow("down");
  });
});

describe("countInbox", () => {
  it("counts the notes waiting in the inbox without reading them", async () => {
    const fake = fakeSupabase({ notes: { data: null, count: 4 } });

    expect(await countInbox(fake.client)).toBe(4);
    expect(fake.callsTo("notes", "select")[0].args).toEqual(["id", { count: "exact", head: true }]);
    expect(fake.callsTo("notes", "eq")[0].args).toEqual(["in_inbox", true]);
  });

  it("is nought with nothing counted, and passes on an error", async () => {
    expect(await countInbox(fakeSupabase({ notes: { data: null } }).client)).toBe(0);
    await expect(countInbox(fakeSupabase({ notes: { error: new Error("down") } }).client)).rejects.toThrow("down");
  });
});

describe("listRecentNotes", () => {
  it("lists the filed notes the writer touched last", async () => {
    const fake = fakeSupabase({
      notes: { data: [{ id: "n1", title: "Paper", kind: "idea", updated_at: "2026-12-16T00:00:00Z" }, { id: "n2", title: "Odd", kind: "rant", updated_at: "2026-12-15T00:00:00Z" }] },
    });

    expect(await listRecentNotes(fake.client, 5)).toEqual([
      { id: "n1", title: "Paper", kind: "idea", updatedAt: "2026-12-16T00:00:00Z" },
      { id: "n2", title: "Odd", kind: null, updatedAt: "2026-12-15T00:00:00Z" },
    ]);
    expect(fake.callsTo("notes", "eq")[0].args).toEqual(["in_inbox", false]);
    expect(fake.callsTo("notes", "order")[0].args).toEqual(["updated_at", { ascending: false }]);
    expect(fake.callsTo("notes", "limit")[0].args).toEqual([5]);
  });

  it("passes on an error", async () => {
    await expect(listRecentNotes(fakeSupabase({ notes: { error: new Error("down") } }).client, 5)).rejects.toThrow("down");
  });
});

describe("listNotes in the inbox", () => {
  it("names an untitled capture by its first line", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [{ ...row, title: "", body: "Heard it\non the train" }] } });
    const [note] = await listNotes(client, { section: "inbox" });
    expect(note.title).toBe("Heard it");
    expect(String(callsTo("notes", "select")[0].args[0])).toContain("body");
  });
});

describe("getNoteTitle", () => {
  it("reads a note's title, and is null for a note the writer cannot see", async () => {
    const fake = fakeSupabase({ notes: [{ data: { title: "Paper beats screens", body: "" } }, { data: null }] });
    expect(await getNoteTitle(fake.client, "n1")).toBe("Paper beats screens");
    expect(fake.callsTo("notes", "select")[0].args).toEqual(["title, body"]);
    expect(await getNoteTitle(fake.client, "n2")).toBeNull();
  });

  it("names an untitled capture by its first line", async () => {
    const fake = fakeSupabase({ notes: { data: { title: "", body: "The bridge hums\nat night" } } });
    expect(await getNoteTitle(fake.client, "n1")).toBe("The bridge hums");
  });

  it("passes on an error", async () => {
    await expect(getNoteTitle(fakeSupabase({ notes: { error: new Error("down") } }).client, "n1")).rejects.toThrow("down");
  });
});

describe("getNote", () => {
  it("reads one note, with its path in the vault it came from", async () => {
    const { client } = fakeSupabase({
      notes: { data: { ...row, source: null, source_path: "ideas/A.md", body: "# Body", in_inbox: false } },
    });

    expect(await getNote(client, "n1")).toMatchObject({
      id: "n1",
      body: "# Body",
      source: null,
      sourcePath: "ideas/A.md",
      inInbox: false,
      tags: [{ name: "paper" }, { name: "writing" }],
    });
  });

  it("gives null for a note the writer cannot see, and passes on errors", async () => {
    expect(await getNote(fakeSupabase({ notes: { data: null } }).client, "n1")).toBeNull();
    await expect(getNote(fakeSupabase({ notes: { error: new Error("down") } }).client, "n1")).rejects.toThrow(
      "down",
    );
  });
});

describe("listTags", () => {
  it("lists the workspace's tags", async () => {
    const tags = [{ id: "t1", name: "paper" }];
    expect(await listTags(fakeSupabase({ tags: { data: tags } }).client)).toEqual(tags);
    await expect(listTags(fakeSupabase({ tags: { error: new Error("down") } }).client)).rejects.toThrow("down");
  });
});

const a = { id: "a", title: "Writing is thinking" };
const b = { id: "b", title: "Drafts stall" };
const c = { id: "c", title: "A claim is a bet" };

describe("getLinkedNotes", () => {
  it("lists the other note of each link, most recently linked first, then by title", async () => {
    const { client, callsTo } = fakeSupabase({
      note_links: {
        data: [
          { note_a: "a", note_b: "b", created_at: "2026-12-01T00:00:00Z", a, b },
          { note_a: "a", note_b: "c", created_at: "2026-12-02T00:00:00Z", a, b: c },
          { note_a: "0", note_b: "a", created_at: "2026-12-01T00:00:00Z", a: { id: "0", title: "Zebra" }, b: a },
          // A note the reader cannot see is left out.
          { note_a: "a", note_b: "d", created_at: "2026-12-03T00:00:00Z", a, b: null },
        ],
      },
    });

    expect(await getLinkedNotes(client, "a")).toEqual([c, b, { id: "0", title: "Zebra" }]);
    expect(callsTo("note_links", "or")[0].args).toEqual(["note_a.eq.a,note_b.eq.a"]);
  });

  it("names a linked capture with no title by its first line", async () => {
    const capture = { id: "k", title: "", body: "Seen by the river\nmore" };
    const { client } = fakeSupabase({
      note_links: { data: [{ note_a: "a", note_b: "k", created_at: "2026-12-01T00:00:00Z", a, b: capture }] },
    });
    expect(await getLinkedNotes(client, "a")).toEqual([{ id: "k", title: "Seen by the river" }]);
    expect(await getLinksFrom(client, ["a"])).toEqual([{ from: "a", to: { id: "k", title: "Seen by the river" } }]);
  });

  it("passes on an error", async () => {
    const { client } = fakeSupabase({ note_links: { error: new Error("down") } });
    await expect(getLinkedNotes(client, "a")).rejects.toThrow("down");
  });
});

describe("getLinksFrom", () => {
  it("reads each link from the given notes' side", async () => {
    const { client, callsTo } = fakeSupabase({
      note_links: {
        data: [
          { note_a: "a", note_b: "c", created_at: "", a, b: c },
          { note_a: "a", note_b: "b", created_at: "", a, b },
        ],
      },
    });

    expect(await getLinksFrom(client, ["b", "c"])).toEqual([
      { from: "c", to: a },
      { from: "b", to: a },
    ]);
    expect(callsTo("note_links", "or")[0].args).toEqual(["note_a.in.(b,c),note_b.in.(b,c)"]);
  });

  it("reads both ends of a link between two of the given notes", async () => {
    const { client } = fakeSupabase({ note_links: { data: [{ note_a: "a", note_b: "b", created_at: "", a, b }] } });
    expect(await getLinksFrom(client, ["a", "b"])).toEqual([
      { from: "a", to: b },
      { from: "b", to: a },
    ]);
  });

  it("asks for nothing when there are no notes", async () => {
    const { client, calls } = fakeSupabase();
    expect(await getLinksFrom(client, [])).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("passes on an error", async () => {
    const { client } = fakeSupabase({ note_links: { error: new Error("down") } });
    await expect(getLinksFrom(client, ["a"])).rejects.toThrow("down");
  });
});
