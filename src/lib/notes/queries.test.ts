import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { getNote, listNotes, listTags } from "./queries";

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

  it("passes on a database error", async () => {
    const { client } = fakeSupabase({ notes: { error: new Error("down") } });
    await expect(listNotes(client, { section: "inbox" })).rejects.toThrow("down");
  });
});

describe("getNote", () => {
  it("reads one note", async () => {
    const { client } = fakeSupabase({
      notes: { data: { ...row, source: null, body: "# Body", in_inbox: false } },
    });

    expect(await getNote(client, "n1")).toMatchObject({
      id: "n1",
      body: "# Body",
      source: null,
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
