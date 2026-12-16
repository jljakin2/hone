import { describe, expect, it } from "vitest";

import { fakeSupabase } from "@/test/fake-supabase";

import { listPile } from "./pile";

const bucket = "storage:note-images";

describe("listPile", () => {
  it("gives the inbox newest first, with each capture's images signed and its links' previews", async () => {
    const { client, callsTo } = fakeSupabase({
      notes: {
        data: [
          {
            id: "n2",
            title: "",
            body: "Read https://example.com/a",
            created_at: "2026-12-16T10:00:00Z",
            note_images: [],
          },
          {
            id: "n1",
            title: "Heard on the train",
            body: "",
            created_at: "2026-12-15T10:00:00Z",
            note_images: [
              { id: "i2", storage_path: "w/n1/i2.jpg", width: 800, height: 600, created_at: "2026-12-15T10:02:00Z" },
              { id: "i1", storage_path: "w/n1/i1.png", width: 10, height: 20, created_at: "2026-12-15T10:01:00Z" },
            ],
          },
        ],
      },
      link_previews: { data: [{ url: "https://example.com/a", title: "A page", site_name: "Example" }] },
      [bucket]: {
        data: [
          { path: "w/n1/i1.png", signedUrl: "https://signed/i1", error: null },
          { path: "w/n1/i2.jpg", signedUrl: "https://signed/i2", error: null },
        ],
      },
    });

    expect(await listPile(client)).toEqual([
      {
        id: "n2",
        title: "",
        body: "Read https://example.com/a",
        createdAt: "2026-12-16T10:00:00Z",
        images: [],
        previews: [{ url: "https://example.com/a", title: "A page", siteName: "Example" }],
      },
      {
        id: "n1",
        title: "Heard on the train",
        body: "",
        createdAt: "2026-12-15T10:00:00Z",
        images: [
          { id: "i1", path: "w/n1/i1.png", url: "https://signed/i1", width: 10, height: 20 },
          { id: "i2", path: "w/n1/i2.jpg", url: "https://signed/i2", width: 800, height: 600 },
        ],
        previews: [],
      },
    ]);
    expect(callsTo("notes", "eq")[0].args).toEqual(["in_inbox", true]);
    expect(callsTo("notes", "order")[0].args).toEqual(["created_at", { ascending: false }]);
    expect(callsTo("link_previews", "in")[0].args).toEqual(["url", ["https://example.com/a"]]);
  });

  it("reads no previews or signatures for a pile of words alone", async () => {
    const { client, callsTo } = fakeSupabase({
      notes: { data: [{ id: "n1", title: "", body: "Just words", created_at: "2026-12-15T10:00:00Z", note_images: [] }] },
    });

    expect((await listPile(client))[0].previews).toEqual([]);
    expect(callsTo("link_previews")).toEqual([]);
    expect(callsTo(bucket)).toEqual([]);
  });

  it("reads one capture alone, for its own page", async () => {
    const { client, callsTo } = fakeSupabase({ notes: { data: [] } });
    await listPile(client, { id: "n9" });
    expect(callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["in_inbox", true],
      ["id", "n9"],
    ]);
  });
});
