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

const readPreview = vi.fn();
vi.mock("@/lib/links/preview", async (original) => ({
  ...(await original<typeof import("@/lib/links/preview")>()),
  readPreview: (url: string) => readPreview(url),
}));

const {
  fileCapture,
  holdCapture,
  previewLinks,
  recordImage,
  removeCapture,
  removeImage,
  saveCapture,
  signImage,
} = await import("./capture-actions");

// The writer the page saves for, who must be the one signed in.
const writer = "user-1";
const noteId = "4f0c1d1e-8a33-4a4b-9c4d-0c7a1d2b3e4f";
const workspaceId = "6b1f0a52-1c7e-4c55-9d3e-3a1f5e2b7c90";
const imageId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const bucket = "storage:note-images";

beforeEach(() => {
  revalidatePath.mockClear();
  readPreview.mockReset();
});

describe("every capture action", () => {
  it("sends a signed-out visitor to sign in", async () => {
    fake = fakeSupabase({}, null);
    await expect(saveCapture(writer, noteId, "A thought")).rejects.toThrow("redirect /sign-in");
    await expect(fileCapture(noteId, "idea", "")).rejects.toThrow("redirect /sign-in");
    await expect(removeImage(imageId)).rejects.toThrow("redirect /sign-in");
  });

  it("refuses, for good, to keep anything for a writer who is no longer the one signed in", async () => {
    fake = fakeSupabase();
    const refused = { error: expect.any(String), refused: true };
    expect(await saveCapture("someone-else", noteId, "A private thought")).toEqual(refused);
    expect(await holdCapture("someone-else", noteId)).toEqual(refused);
    expect(
      await recordImage("someone-else", noteId, {
        path: `${workspaceId}/${noteId}/${imageId}.png`,
        type: "image/png",
        bytes: 5,
        width: 1,
        height: 1,
      }),
    ).toEqual(refused);
    expect(fake.calls).toEqual([]);
  });

  it("refuses an id that is not a note's", async () => {
    fake = fakeSupabase();
    expect(await saveCapture(writer, "not-an-id", "A thought")).toEqual({ error: expect.any(String) });
    expect(await removeCapture("not-an-id")).toEqual({ error: expect.any(String) });
    expect(fake.calls).toEqual([]);
  });
});

describe("saveCapture", () => {
  it("writes the words of a capture already in the pile", async () => {
    fake = fakeSupabase({ notes: { data: [{ id: noteId }] } });

    expect(await saveCapture(writer, noteId, "A thought, and more")).not.toHaveProperty("error");
    const [update] = fake.callsTo("notes", "update");
    expect(update.args[0]).toEqual({ body: "A thought, and more", updated_at: expect.any(String) });
    expect(fake.callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["id", noteId],
      ["in_inbox", true],
    ]);
    expect(fake.callsTo("notes", "insert")).toEqual([]);
    // Typing does not reload the page around the writer.
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("puts a new capture in the pile the first time it is saved, untitled", async () => {
    fake = fakeSupabase({ notes: [{ data: [] }, {}], workspaces: { data: { id: workspaceId } } });

    expect(await saveCapture(writer, noteId, "A new thought")).not.toHaveProperty("error");
    expect(fake.callsTo("notes", "insert")[0].args[0]).toEqual({
      id: noteId,
      workspace_id: workspaceId,
      title: "",
      body: "A new thought",
      in_inbox: true,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("brings a removed capture back where it was", async () => {
    fake = fakeSupabase({ notes: [{ data: [] }, {}], workspaces: { data: { id: workspaceId } } });
    const createdAt = "2026-12-01T10:00:00.000Z";

    expect(await saveCapture(writer, noteId, "Back again", createdAt)).not.toHaveProperty("error");
    expect(fake.callsTo("notes", "insert")[0].args[0]).toMatchObject({ created_at: createdAt });
  });

  it("does not let a capture claim a time in the future", async () => {
    fake = fakeSupabase({ notes: [{ data: [] }, {}], workspaces: { data: { id: workspaceId } } });
    await saveCapture(writer, noteId, "Later", "2999-01-01T00:00:00.000Z");
    expect(fake.callsTo("notes", "insert")[0].args[0]).not.toHaveProperty("created_at");
  });

  it("writes again when another save made the capture a moment before", async () => {
    fake = fakeSupabase({
      notes: [{ data: [] }, { error: { code: "23505" } }, { data: [{ id: noteId }] }],
      workspaces: { data: { id: workspaceId } },
    });

    expect(await saveCapture(writer, noteId, "Raced")).not.toHaveProperty("error");
    expect(fake.callsTo("notes", "update")).toHaveLength(2);
  });

  it("keeps a capture of 500,000 characters, counted as the database counts them", async () => {
    fake = fakeSupabase({ notes: { data: [{ id: noteId }] } });
    expect(await saveCapture(writer, noteId, "😀".repeat(500_000))).not.toHaveProperty("error");
  });

  it("refuses words longer than a note holds", async () => {
    fake = fakeSupabase();
    // Final, not a failure to try again: the card says so and stops.
    expect(await saveCapture(writer, noteId, "a".repeat(500_001))).toEqual({
      error: "Too long to keep as one capture. Split it.",
      refused: true,
    });
    expect(fake.calls).toEqual([]);
  });

  it("says so when the save fails", async () => {
    fake = fakeSupabase({ notes: { error: { code: "500" } } });
    expect(await saveCapture(writer, noteId, "Lost?")).toEqual({ error: expect.any(String) });
  });
});

describe("removeCapture", () => {
  it("takes an emptied capture out of the pile", async () => {
    fake = fakeSupabase({ note_images: { data: [] }, notes: { data: [{ id: noteId }] } });

    expect(await removeCapture(noteId)).toEqual({});
    expect(fake.callsTo("notes", "delete")).toHaveLength(1);
    expect(fake.callsTo("notes", "eq").map((call) => call.args)).toEqual([
      ["id", noteId],
      ["in_inbox", true],
      // A note caught before captures had no title keeps it, and is not deleted.
      ["title", ""],
      // Nor is one that has words in it after all.
      ["body", ""],
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("keeps a capture that still holds an image", async () => {
    fake = fakeSupabase({ note_images: { data: [{ id: imageId }] } });

    expect(await removeCapture(noteId)).toEqual({});
    expect(fake.callsTo("notes", "delete")).toEqual([]);
  });
});

describe("fileCapture", () => {
  it("files a capture with the kind and the title the writer gave", async () => {
    fake = fakeSupabase({ notes: [{ data: { title: "", body: "Words" } }, { data: [{ id: noteId }] }] });

    expect(await fileCapture(noteId, "question", "  Why paper? ")).toEqual({ filed: true });
    expect(fake.callsTo("notes", "update")[0].args[0]).toEqual({
      title: "Why paper?",
      kind: "question",
      in_inbox: false,
      updated_at: expect.any(String),
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("names an untitled capture by its first line", async () => {
    fake = fakeSupabase({
      notes: [{ data: { title: "", body: "\nPaper is slower, so I think\nmore" } }, { data: [{ id: noteId }] }],
    });

    expect(await fileCapture(noteId, "idea", "")).toEqual({ filed: true });
    expect(fake.callsTo("notes", "update")[0].args[0]).toMatchObject({ title: "Paper is slower, so I think" });
  });

  it("keeps the title a note already had", async () => {
    fake = fakeSupabase({ notes: [{ data: { title: "Buy the book", body: "" } }, { data: [{ id: noteId }] }] });

    expect(await fileCapture(noteId, "idea", "")).toEqual({ filed: true });
    expect(fake.callsTo("notes", "update")[0].args[0]).toMatchObject({ title: "Buy the book" });
  });

  it("asks for a title when the capture has no words", async () => {
    fake = fakeSupabase({ notes: { data: { title: "", body: "" } } });

    expect(await fileCapture(noteId, "idea", " ")).toEqual({ error: "Give it a title.", needsTitle: true });
    expect(fake.callsTo("notes", "update")).toEqual([]);
  });

  it("refuses a kind Hone does not have", async () => {
    fake = fakeSupabase();
    expect(await fileCapture(noteId, "essay", "Title")).toEqual({ error: expect.any(String) });
    expect(fake.calls).toEqual([]);
  });

  it("refuses a title too long to keep", async () => {
    fake = fakeSupabase({ notes: { data: { title: "", body: "" } } });
    expect(await fileCapture(noteId, "idea", "a".repeat(301))).toEqual({ error: expect.any(String) });
  });
});

describe("holdCapture", () => {
  it("makes an empty capture for an image to go in, leaving one already there alone", async () => {
    const createdAt = "2026-12-01T10:00:00.000Z";
    fake = fakeSupabase({ notes: [{}, { error: { code: "23505" } }], workspaces: { data: { id: workspaceId } } });

    expect(await holdCapture(writer, noteId, createdAt)).toEqual({});
    expect(fake.callsTo("notes", "insert")[0].args[0]).toEqual({
      id: noteId,
      workspace_id: workspaceId,
      title: "",
      body: "",
      in_inbox: true,
      created_at: createdAt,
    });
    expect(await holdCapture(writer, noteId, createdAt)).toEqual({});
    expect(fake.callsTo("notes", "update")).toEqual([]);
  });

  it("says so when it cannot", async () => {
    fake = fakeSupabase({ notes: { error: { code: "42501" } }, workspaces: { data: { id: workspaceId } } });
    expect(await holdCapture(writer, noteId)).toEqual({ error: expect.any(String) });
    expect(await holdCapture(writer, "not-an-id")).toEqual({ error: expect.any(String) });
  });
});

describe("recordImage", () => {
  const image = {
    path: `${workspaceId}/${noteId}/${imageId}.jpg`,
    type: "image/jpeg",
    bytes: 2048,
    width: 1600,
    height: 1200,
  };

  it("records an uploaded image and gives back where to show it", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: workspaceId } },
      note_images: { data: { id: imageId } },
      [bucket]: { data: { signedUrl: "https://storage.example/signed" } },
    });

    expect(await recordImage(writer, noteId, image)).toEqual({
      image: { id: imageId, path: image.path, url: "https://storage.example/signed", width: 1600, height: 1200 },
    });
    expect(fake.callsTo("note_images", "insert")[0].args[0]).toEqual({
      workspace_id: workspaceId,
      note_id: noteId,
      storage_path: image.path,
      content_type: "image/jpeg",
      byte_size: 2048,
      width: 1600,
      height: 1200,
    });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("gives back the record already made when an upload cut off by a reload is sent again", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: workspaceId } },
      note_images: [{ error: { code: "23505" } }, { data: { id: imageId } }],
      [bucket]: { data: { signedUrl: "https://storage.example/signed" } },
    });

    expect(await recordImage(writer, noteId, image)).toEqual({
      image: { id: imageId, path: image.path, url: "https://storage.example/signed", width: 1600, height: 1200 },
    });
    expect(fake.callsTo("note_images", "eq").map((call) => call.args)).toEqual([
      ["storage_path", image.path],
      ["note_id", noteId],
    ]);
  });

  it("refuses a file that is not an image Hone keeps", async () => {
    fake = fakeSupabase();
    expect(await recordImage(writer, noteId, { ...image, type: "image/svg+xml" })).toEqual({ error: expect.any(String) });
    expect(await recordImage(writer, noteId, { ...image, bytes: 11 * 1024 * 1024 })).toEqual({ error: expect.any(String) });
    expect(await recordImage(writer, noteId, { ...image, width: 0 })).toEqual({ error: expect.any(String) });
    expect(fake.calls).toEqual([]);
  });

  it("refuses a path outside the note's own folder", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: workspaceId } } });
    expect(await recordImage(writer, noteId, { ...image, path: `other/${noteId}/${imageId}.jpg` })).toEqual({
      error: expect.any(String),
    });
    expect(fake.callsTo("note_images", "insert")).toEqual([]);
  });
});

describe("removeImage", () => {
  it("deletes the file and its record", async () => {
    const path = `${workspaceId}/${noteId}/${imageId}.jpg`;
    fake = fakeSupabase({ note_images: [{ data: { storage_path: path } }, { data: [{ id: imageId }] }], [bucket]: {} });

    expect(await removeImage(imageId)).toEqual({});
    expect(fake.callsTo(bucket, "remove")[0].args[0]).toEqual([path]);
    expect(fake.callsTo("note_images", "delete")).toHaveLength(1);
  });

  it("does nothing with an image the writer cannot see", async () => {
    fake = fakeSupabase({ note_images: { data: null } });
    expect(await removeImage(imageId)).toEqual({ error: expect.any(String) });
    expect(fake.callsTo(bucket)).toEqual([]);
  });
});

describe("signImage", () => {
  it("gives a fresh address for an image the writer can see", async () => {
    const path = `${workspaceId}/${noteId}/${imageId}.jpg`;
    fake = fakeSupabase({ note_images: { data: { id: imageId } }, [bucket]: { data: { signedUrl: "https://new" } } });
    expect(await signImage(path)).toEqual({ url: "https://new" });
  });

  it("gives nothing for one they cannot", async () => {
    fake = fakeSupabase({ note_images: { data: null } });
    expect(await signImage("a/b/c.jpg")).toEqual({ url: null });
  });
});

describe("previewLinks", () => {
  it("reads only the links that have no preview yet, and keeps what it read", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: workspaceId, body: "See https://a.example/x and https://b.example/y" } },
      link_previews: [{ data: [{ url: "https://a.example/x", title: "A", site_name: "a.example" }] }, {}],
    });
    readPreview.mockResolvedValue({ title: "B page", siteName: "B" });

    expect(await previewLinks(noteId)).toEqual({
      previews: [
        { url: "https://a.example/x", title: "A", siteName: "a.example" },
        { url: "https://b.example/y", title: "B page", siteName: "B" },
      ],
    });
    expect(readPreview).toHaveBeenCalledTimes(1);
    expect(fake.callsTo("link_previews", "upsert")[0].args).toEqual([
      [{ workspace_id: workspaceId, url: "https://b.example/y", title: "B page", site_name: "B" }],
      { onConflict: "workspace_id,url", ignoreDuplicates: true },
    ]);
  });

  it("remembers a page that could not be read, so it is not read again and again", async () => {
    fake = fakeSupabase({
      notes: { data: { workspace_id: workspaceId, body: "https://c.example/z" } },
      link_previews: [{ data: [] }, {}],
    });
    readPreview.mockResolvedValue(null);

    expect(await previewLinks(noteId)).toEqual({
      previews: [{ url: "https://c.example/z", title: null, siteName: null }],
    });
    expect(fake.callsTo("link_previews", "upsert")[0].args[0]).toEqual([
      { workspace_id: workspaceId, url: "https://c.example/z", title: null, site_name: null },
    ]);
  });

  it("does nothing for a capture with no links", async () => {
    fake = fakeSupabase({ notes: { data: { workspace_id: workspaceId, body: "No links here" } } });
    expect(await previewLinks(noteId)).toEqual({ previews: [] });
    expect(fake.callsTo("link_previews")).toEqual([]);
  });
});
