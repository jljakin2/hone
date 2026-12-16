import {
  adminClient,
  anonClient,
  createAccount,
  deleteAccount,
  expect,
  signInAs,
  test,
  type Account,
} from "./support/accounts";
import { imageBucket, onePixelPng, removeImageFiles, imageFilesUnder } from "./support/images";

test.describe("inbox captures, images and link previews row-level security", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let firstWorkspaceId: string;
  let secondWorkspaceId: string;
  let noteId: string;
  let path: string;
  const url = "https://example.com/private-reading";

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    const workspaces = await adminClient()
      .from("workspaces")
      .select("id, created_by")
      .in("created_by", [first.id, second.id]);
    if (workspaces.error) throw workspaces.error;
    firstWorkspaceId = workspaces.data.find((w) => w.created_by === first.id)!.id;
    secondWorkspaceId = workspaces.data.find((w) => w.created_by === second.id)!.id;

    // The first account captures through the API, as the app does: an
    // untitled note, a photo in it, and a preview of a link it holds.
    const client = anonClient();
    await signInAs(client, first);
    const note = await client
      .from("notes")
      .insert({ workspace_id: firstWorkspaceId, title: "", body: `A private thought ${url}`, in_inbox: true })
      .select("id")
      .single();
    if (note.error) throw note.error;
    noteId = note.data.id;

    path = `${firstWorkspaceId}/${noteId}/photo.png`;
    const upload = await client.storage.from(imageBucket).upload(path, onePixelPng(), { contentType: "image/png" });
    if (upload.error) throw upload.error;
    const image = await client.from("note_images").insert({
      workspace_id: firstWorkspaceId,
      note_id: noteId,
      storage_path: path,
      content_type: "image/png",
      byte_size: onePixelPng().byteLength,
      width: 1,
      height: 1,
    });
    if (image.error) throw image.error;
    const preview = await client
      .from("link_previews")
      .insert({ workspace_id: firstWorkspaceId, url, title: "Private reading", site_name: "Example" });
    if (preview.error) throw preview.error;
  });

  test.afterAll(async () => {
    const workspaces = [firstWorkspaceId, secondWorkspaceId].filter(Boolean);
    await removeImageFiles(workspaces);
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!workspaces.length) return;

    const admin = adminClient();
    for (const table of ["notes", "note_images", "link_previews"] as const) {
      const { count } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .in("workspace_id", workspaces);
      expect(count).toBe(0);
    }
    expect(await imageFilesUnder(workspaces)).toEqual([]);
  });

  test("the first account reads its own capture, image file and link preview", async () => {
    const client = anonClient();
    await signInAs(client, first);

    const notes = await client.from("notes").select("id, title").eq("id", noteId);
    expect(notes.data).toEqual([{ id: noteId, title: "" }]);
    const images = await client.from("note_images").select("storage_path");
    expect(images.data).toEqual([{ storage_path: path }]);
    const previews = await client.from("link_previews").select("title");
    expect(previews.data).toEqual([{ title: "Private reading" }]);

    const signed = await client.storage.from(imageBucket).createSignedUrl(path, 60);
    expect(signed.error).toBeNull();
    const download = await client.storage.from(imageBucket).download(path);
    expect(download.error).toBeNull();
  });

  test("a capture cannot be filed without a title", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const filed = await client.from("notes").update({ in_inbox: false, kind: "idea" }).eq("id", noteId);
    expect(filed.error?.code).toBe("23514");
  });

  test("another account cannot see the capture, its image or its link preview", async () => {
    const client = anonClient();
    await signInAs(client, second);

    expect((await client.from("notes").select("id").eq("id", noteId)).data).toEqual([]);
    expect((await client.from("note_images").select("id")).data).toEqual([]);
    expect((await client.from("link_previews").select("url")).data).toEqual([]);
  });

  test("another account cannot open, list or sign the image file", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const bucket = client.storage.from(imageBucket);

    expect((await bucket.download(path)).error).not.toBeNull();
    expect((await bucket.createSignedUrl(path, 60)).error).not.toBeNull();
    const listed = await bucket.list(`${firstWorkspaceId}/${noteId}`);
    expect(listed.data ?? []).toEqual([]);
  });

  test("another account cannot add files or images to the first account's capture", async () => {
    const client = anonClient();
    await signInAs(client, second);

    const upload = await client.storage
      .from(imageBucket)
      .upload(`${firstWorkspaceId}/${noteId}/planted.png`, onePixelPng(), { contentType: "image/png" });
    expect(upload.error).not.toBeNull();
    // Into its own workspace's folder, but under the other account's note.
    const sideways = await client.storage
      .from(imageBucket)
      .upload(`${secondWorkspaceId}/${noteId}/planted.png`, onePixelPng(), { contentType: "image/png" });
    expect(sideways.error).not.toBeNull();

    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const row = await client.from("note_images").insert({
        workspace_id,
        note_id: noteId,
        storage_path: `${workspace_id}/${noteId}/planted.png`,
        content_type: "image/png",
        byte_size: 1,
        width: 1,
        height: 1,
      });
      expect(row.error).not.toBeNull();
    }
    const preview = await client
      .from("link_previews")
      .insert({ workspace_id: firstWorkspaceId, url: "https://example.com/planted", title: "Planted" });
    expect(preview.error).not.toBeNull();
  });

  test("another account cannot change or delete the capture, its image or its preview", async () => {
    const client = anonClient();
    await signInAs(client, second);

    const note = await client.from("notes").update({ body: "Changed" }).eq("id", noteId).select("id");
    expect(note.data).toEqual([]);
    const preview = await client.from("link_previews").update({ title: "Changed" }).eq("url", url).select("url");
    expect(preview.data).toEqual([]);
    const image = await client.from("note_images").delete().eq("storage_path", path).select("id");
    expect(image.data).toEqual([]);
    await client.storage.from(imageBucket).remove([path]);

    const admin = adminClient();
    const kept = await admin.from("notes").select("body").eq("id", noteId).single();
    expect(kept.data?.body).toBe(`A private thought ${url}`);
    const keptPreview = await admin.from("link_previews").select("title").eq("url", url).single();
    expect(keptPreview.data?.title).toBe("Private reading");
    expect(await imageFilesUnder([firstWorkspaceId])).toEqual([path]);
  });
});
