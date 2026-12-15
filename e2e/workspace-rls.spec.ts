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

test.describe("workspace row-level security", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let firstWorkspaceId: string;

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();

    const { data, error } = await adminClient()
      .from("workspaces")
      .select("id")
      .eq("created_by", first.id)
      .single();
    if (error) throw error;
    firstWorkspaceId = data.id;
  });

  test.afterAll(async () => {
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!firstWorkspaceId) return;

    const { count } = await adminClient()
      .from("workspaces")
      .select("id", { count: "exact", head: true })
      .eq("id", firstWorkspaceId);
    expect(count).toBe(0);
  });

  test("the first account reads its own workspace and membership", async () => {
    const client = anonClient();
    await signInAs(client, first);

    const workspaces = await client.from("workspaces").select("id");
    expect(workspaces.error).toBeNull();
    expect(workspaces.data).toEqual([{ id: firstWorkspaceId }]);

    const members = await client.from("workspace_members").select("workspace_id, user_id");
    expect(members.error).toBeNull();
    expect(members.data).toEqual([{ workspace_id: firstWorkspaceId, user_id: first.id }]);
  });

  test("a second account cannot read or change the first account's workspace or membership", async () => {
    const client = anonClient();
    await signInAs(client, second);
    const admin = adminClient();

    const read = await client.from("workspaces").select("id").eq("id", firstWorkspaceId);
    expect(read.data).toEqual([]);

    const readMembers = await client
      .from("workspace_members")
      .select("user_id")
      .eq("workspace_id", firstWorkspaceId);
    expect(readMembers.data).toEqual([]);

    const rename = await client
      .from("workspaces")
      .update({ name: "Taken" })
      .eq("id", firstWorkspaceId)
      .select();
    expect(rename.data ?? []).toEqual([]);

    const join = await client
      .from("workspace_members")
      .insert({ workspace_id: firstWorkspaceId, user_id: second.id });
    expect(join.error).not.toBeNull();

    const remove = await client.from("workspaces").delete().eq("id", firstWorkspaceId).select();
    expect(remove.data ?? []).toEqual([]);

    const removeMember = await client
      .from("workspace_members")
      .delete()
      .eq("workspace_id", firstWorkspaceId)
      .select();
    expect(removeMember.data ?? []).toEqual([]);

    const after = await admin
      .from("workspaces")
      .select("name, workspace_members(user_id)")
      .eq("id", firstWorkspaceId)
      .single();
    expect(after.error).toBeNull();
    expect(after.data).toEqual({
      name: "My workspace",
      workspace_members: [{ user_id: first.id }],
    });
  });

  test("a signed-out visitor reads no workspaces or memberships", async () => {
    const client = anonClient();

    const workspaces = await client.from("workspaces").select("id");
    expect(workspaces.data ?? []).toEqual([]);

    const members = await client.from("workspace_members").select("user_id");
    expect(members.data ?? []).toEqual([]);
  });
});
