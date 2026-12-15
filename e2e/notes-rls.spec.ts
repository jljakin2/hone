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

test.describe("notes and tags row-level security", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let firstWorkspaceId: string;
  let secondWorkspaceId: string;
  let noteId: string;
  let tagId: string;

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    const admin = adminClient();

    const workspaces = await admin
      .from("workspaces")
      .select("id, created_by")
      .in("created_by", [first.id, second.id]);
    if (workspaces.error) throw workspaces.error;
    firstWorkspaceId = workspaces.data.find((w) => w.created_by === first.id)!.id;
    secondWorkspaceId = workspaces.data.find((w) => w.created_by === second.id)!.id;

    // The first account makes its rows through the API, as the app does.
    const client = anonClient();
    await signInAs(client, first);
    const note = await client
      .from("notes")
      .insert({ workspace_id: firstWorkspaceId, title: "Private note", kind: "idea", in_inbox: false })
      .select("id")
      .single();
    if (note.error) throw note.error;
    noteId = note.data.id;

    const tag = await client
      .from("tags")
      .insert({ workspace_id: firstWorkspaceId, name: "private" })
      .select("id")
      .single();
    if (tag.error) throw tag.error;
    tagId = tag.data.id;

    const link = await client
      .from("note_tags")
      .insert({ note_id: noteId, tag_id: tagId, workspace_id: firstWorkspaceId });
    if (link.error) throw link.error;
  });

  test.afterAll(async () => {
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!firstWorkspaceId) return;

    const admin = adminClient();
    for (const table of ["notes", "tags", "note_tags"] as const) {
      const { count } = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .in("workspace_id", [firstWorkspaceId, secondWorkspaceId]);
      expect(count).toBe(0);
    }
  });

  test("the first account reads its own note, tag and note tag", async () => {
    const client = anonClient();
    await signInAs(client, first);

    const notes = await client.from("notes").select("id, note_tags(tag_id)");
    expect(notes.error).toBeNull();
    expect(notes.data).toEqual([{ id: noteId, note_tags: [{ tag_id: tagId }] }]);
  });

  test("a member cannot change who made a note", async () => {
    const client = anonClient();
    await signInAs(client, first);

    const changed = await client.from("notes").update({ created_by: second.id }).eq("id", noteId);
    expect(changed.error?.code).toBe("42501");

    const note = await adminClient().from("notes").select("created_by").eq("id", noteId).single();
    expect(note.data?.created_by).toBe(first.id);
  });

  test("a second account cannot read or change the first account's notes, tags or note tags", async () => {
    const client = anonClient();
    await signInAs(client, second);

    const readNotes = await client.from("notes").select("id");
    expect(readNotes.data).toEqual([]);
    const readTags = await client.from("tags").select("id");
    expect(readTags.data).toEqual([]);
    const readLinks = await client.from("note_tags").select("note_id");
    expect(readLinks.data).toEqual([]);

    const edit = await client.from("notes").update({ title: "Taken" }).eq("id", noteId).select();
    expect(edit.data ?? []).toEqual([]);

    const remove = await client.from("notes").delete().eq("id", noteId).select();
    expect(remove.data ?? []).toEqual([]);

    const untag = await client.from("note_tags").delete().eq("note_id", noteId).select();
    expect(untag.data ?? []).toEqual([]);

    const addNote = await client
      .from("notes")
      .insert({ workspace_id: firstWorkspaceId, title: "Planted" });
    expect(addNote.error).not.toBeNull();

    const addTag = await client.from("tags").insert({ workspace_id: firstWorkspaceId, name: "planted" });
    expect(addTag.error).not.toBeNull();

    // Tagging the first account's note with a tag of the second's own.
    const ownTag = await client
      .from("tags")
      .insert({ workspace_id: secondWorkspaceId, name: "mine" })
      .select("id")
      .single();
    expect(ownTag.error).toBeNull();
    const crossTag = await client
      .from("note_tags")
      .insert({ note_id: noteId, tag_id: ownTag.data!.id, workspace_id: secondWorkspaceId });
    expect(crossTag.error).not.toBeNull();

    // Moving its own note into the first account's workspace.
    const ownNote = await client
      .from("notes")
      .insert({ workspace_id: secondWorkspaceId, title: "Mine" })
      .select("id")
      .single();
    expect(ownNote.error).toBeNull();
    const move = await client
      .from("notes")
      .update({ workspace_id: firstWorkspaceId })
      .eq("id", ownNote.data!.id);
    expect(move.error).not.toBeNull();

    const after = await adminClient()
      .from("notes")
      .select("title, workspace_id, note_tags(tags(name))")
      .eq("workspace_id", firstWorkspaceId);
    expect(after.error).toBeNull();
    expect(after.data).toEqual([
      { title: "Private note", workspace_id: firstWorkspaceId, note_tags: [{ tags: { name: "private" } }] },
    ]);
    const firstTags = await adminClient().from("tags").select("name").eq("workspace_id", firstWorkspaceId);
    expect(firstTags.data).toEqual([{ name: "private" }]);
  });

  test("a signed-out visitor reads no notes, tags or note tags", async () => {
    const client = anonClient();
    for (const table of ["notes", "tags", "note_tags"] as const) {
      const { data } = await client.from(table).select("*");
      expect(data ?? []).toEqual([]);
    }
  });
});
