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

// Deleting a note hands back what went with it, and the undo puts it all back
// (decision 0016). Both run as the caller, so another writer can neither take
// the first one's note nor plant one in their workspace.

test.describe("deleting and restoring a note, row-level security", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let workspace: string;
  let otherWorkspace: string;
  let noteId: string;
  let neighbourId: string;
  let snapshot: unknown;

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    const workspaces = await adminClient()
      .from("workspaces")
      .select("id, created_by")
      .in("created_by", [first.id, second.id]);
    if (workspaces.error) throw workspaces.error;
    workspace = workspaces.data.find((w) => w.created_by === first.id)!.id;
    otherWorkspace = workspaces.data.find((w) => w.created_by === second.id)!.id;

    const client = anonClient();
    await signInAs(client, first);
    const notes = await client
      .from("notes")
      .insert([
        {
          workspace_id: workspace,
          title: "Kept close",
          body: "Mine.",
          kind: "idea",
          in_inbox: false,
          source_path: "Notes/Kept close.md",
          frontmatter: "aliases: [close]",
        },
        { workspace_id: workspace, title: "Next door", body: "", kind: "idea", in_inbox: false },
      ])
      .select("id, title");
    if (notes.error) throw notes.error;
    noteId = notes.data.find((n) => n.title === "Kept close")!.id;
    neighbourId = notes.data.find((n) => n.title === "Next door")!.id;

    const tag = await client.from("tags").insert({ workspace_id: workspace, name: "close" }).select("id").single();
    if (tag.error) throw tag.error;
    const tagged = await client.from("note_tags").insert({ note_id: noteId, tag_id: tag.data.id, workspace_id: workspace });
    if (tagged.error) throw tagged.error;
    const [a, b] = [noteId, neighbourId].sort();
    const linked = await client.from("note_links").insert({ note_a: a, note_b: b, workspace_id: workspace });
    if (linked.error) throw linked.error;
  });

  test.afterAll(async () => {
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!workspace) return;
    for (const table of ["notes", "tags", "note_tags", "note_links"] as const) {
      const { count } = await adminClient()
        .from(table)
        .select("*", { count: "exact", head: true })
        .in("workspace_id", [workspace, otherWorkspace]);
      expect(count).toBe(0);
    }
  });

  test("a second account cannot delete the first account's note", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const taken = await client.rpc("delete_note", { note: noteId });
    expect(taken.error).not.toBeNull();
    expect(taken.data).toBeNull();
    const still = await adminClient().from("notes").select("id").eq("id", noteId);
    expect(still.data).toHaveLength(1);
  });

  test("the first account deletes its note and gets back everything that went with it", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const deleted = await client.rpc("delete_note", { note: noteId });
    expect(deleted.error).toBeNull();
    snapshot = deleted.data;
    expect(snapshot).toMatchObject({
      note: { id: noteId, title: "Kept close", body: "Mine." },
      tags: [expect.objectContaining({})],
      links: [expect.objectContaining({})],
    });
    const gone = await adminClient().from("notes").select("id").eq("id", noteId);
    expect(gone.data).toEqual([]);
  });

  test("a second account cannot restore the first account's note, into either workspace", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const restored = await client.rpc("restore_note", { snapshot: snapshot as never });
    expect(restored.error).not.toBeNull();

    // Nor plant it in its own workspace with the first account's links and tags.
    const moved = structuredClone(snapshot) as { note: { workspace_id: string } };
    moved.note.workspace_id = otherWorkspace;
    const planted = await client.rpc("restore_note", { snapshot: moved as never });
    expect(planted.error ?? null).toBeNull();
    const rows = await adminClient().from("notes").select("id, workspace_id").eq("id", noteId);
    // Its own copy, in its own workspace, with nothing of the first account's tied to it.
    expect(rows.data).toEqual([{ id: noteId, workspace_id: otherWorkspace }]);
    const ties = await adminClient().from("note_links").select("note_a").or(`note_a.eq.${noteId},note_b.eq.${noteId}`);
    expect(ties.data).toEqual([]);
    const tags = await adminClient().from("note_tags").select("tag_id").eq("note_id", noteId);
    expect(tags.data).toEqual([]);
    await adminClient().from("notes").delete().eq("id", noteId);
  });

  test("a restore that cannot be done whole leaves nothing behind", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const broken = structuredClone(snapshot) as Record<string, unknown>;
    // An image row pointing outside the note's folder is refused by the table.
    broken.images = [
      {
        id: crypto.randomUUID(),
        storage_path: `${otherWorkspace}/elsewhere/file.png`,
        content_type: "image/png",
        byte_size: 10,
        width: 1,
        height: 1,
        created_at: new Date().toISOString(),
      },
    ];
    const restored = await client.rpc("restore_note", { snapshot: broken as never });
    expect(restored.error).not.toBeNull();
    const rows = await adminClient().from("notes").select("id").eq("id", noteId);
    expect(rows.data).toEqual([]);
  });

  test("the first account restores its note with its tag, link and the vault file it came from", async () => {
    const client = anonClient();
    await signInAs(client, first);
    const restored = await client.rpc("restore_note", { snapshot: snapshot as never });
    expect(restored.error).toBeNull();
    const note = await client
      .from("notes")
      .select("title, body, source_path, frontmatter, note_tags(tags(name))")
      .eq("id", noteId)
      .single();
    expect(note.data).toEqual({
      title: "Kept close",
      body: "Mine.",
      source_path: "Notes/Kept close.md",
      frontmatter: "aliases: [close]",
      note_tags: [{ tags: { name: "close" } }],
    });
    const links = await client.from("note_links").select("note_a, note_b");
    expect(links.data).toHaveLength(1);
  });
});
