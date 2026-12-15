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
import { workspaceIdOf } from "./support/notes";

const notes = [
  { path: "a.md", title: "First A", body: "[[b]]", kind: "idea", tags: ["shared"], frontmatter: "x: 1" },
  { path: "b.md", title: "First B", body: "", kind: "idea", tags: [], frontmatter: null },
];

test.describe("vault import row-level security", () => {
  let first: Account;
  let second: Account;
  let firstWorkspaceId: string;
  let secondWorkspaceId: string;

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    firstWorkspaceId = await workspaceIdOf(first.id);
    secondWorkspaceId = await workspaceIdOf(second.id);

    const client = anonClient();
    await signInAs(client, first);
    const imported = await client.rpc("import_vault_notes", { p_workspace_id: firstWorkspaceId, p_notes: notes });
    expect(imported.data).toEqual({ notes: 2, tags: 1 });
  });

  test.afterAll(async () => {
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!firstWorkspaceId) return;
    const { count } = await adminClient()
      .from("notes")
      .select("*", { count: "exact", head: true })
      .in("workspace_id", [firstWorkspaceId, secondWorkspaceId]);
    expect(count).toBe(0);
  });

  test("a second account cannot import into, link in, or read the paths of the first account's workspace", async () => {
    const client = anonClient();
    await signInAs(client, second);

    const intoFirst = await client.rpc("import_vault_notes", {
      p_workspace_id: firstWorkspaceId,
      p_notes: [{ ...notes[0], path: "c.md", title: "Planted" }],
    });
    expect(intoFirst.error).not.toBeNull();

    const linkFirst = await client.rpc("import_vault_links", {
      p_workspace_id: firstWorkspaceId,
      p_links: [["a.md", "b.md"]],
    });
    expect(linkFirst.data ?? 0).toBe(0);

    const read = await client.from("notes").select("source_path, frontmatter");
    expect(read.data).toEqual([]);

    const admin = adminClient();
    const firstNotes = await admin.from("notes").select("title").eq("workspace_id", firstWorkspaceId).order("title");
    expect(firstNotes.data).toEqual([{ title: "First A" }, { title: "First B" }]);
    const firstLinks = await admin
      .from("note_links")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", firstWorkspaceId);
    expect(firstLinks.count).toBe(0);
  });

  test("a signed-out visitor cannot import", async () => {
    const { error } = await anonClient().rpc("import_vault_notes", {
      p_workspace_id: firstWorkspaceId,
      p_notes: notes,
    });
    expect(error).not.toBeNull();
  });

  test("a path is imported once per workspace, and a member cannot change it", async () => {
    const client = anonClient();
    await signInAs(client, first);

    const again = await client.rpc("import_vault_notes", { p_workspace_id: firstWorkspaceId, p_notes: notes });
    expect(again.data).toEqual({ notes: 0, tags: 0 });

    const duplicate = await adminClient()
      .from("notes")
      .insert({ workspace_id: firstWorkspaceId, created_by: first.id, title: "Copy", kind: "idea", source_path: "a.md" });
    expect(duplicate.error?.code).toBe("23505");

    const move = await client.from("notes").update({ source_path: "moved.md" }).eq("source_path", "a.md");
    expect(move.error).not.toBeNull();
  });
});
