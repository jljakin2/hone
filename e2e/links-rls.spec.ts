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
import { seedNotes, workspaceIdOf } from "./support/notes";

// A link is stored once, with the smaller note id first.
function pair(one: string, other: string) {
  return one < other ? { note_a: one, note_b: other } : { note_a: other, note_b: one };
}

test.describe("note links row-level security", () => {
  // In order, in one worker, so each account signs in once for the whole file.
  test.describe.configure({ mode: "default" });

  let first: Account;
  let second: Account;
  let firstWorkspaceId: string;
  let secondWorkspaceId: string;
  let firstNotes: string[];
  let secondNotes: string[];

  test.beforeAll(async () => {
    first = await createAccount();
    second = await createAccount();
    firstWorkspaceId = await workspaceIdOf(first.id);
    secondWorkspaceId = await workspaceIdOf(second.id);
    firstNotes = await seedNotes(first.id, [
      { title: "First A", kind: "idea" },
      { title: "First B", kind: "idea" },
      { title: "First C", kind: "idea" },
    ]);
    secondNotes = await seedNotes(second.id, [{ title: "Second A", kind: "idea" }]);

    // The first account links its notes through the API, as the app does.
    const client = anonClient();
    await signInAs(client, first);
    const link = await client
      .from("note_links")
      .insert({ ...pair(firstNotes[0], firstNotes[1]), workspace_id: firstWorkspaceId });
    if (link.error) throw link.error;
  });

  test.afterAll(async () => {
    await Promise.all([first, second].filter(Boolean).map((a) => deleteAccount(a.id)));
    if (!firstWorkspaceId) return;
    const { count } = await adminClient()
      .from("note_links")
      .select("*", { count: "exact", head: true })
      .in("workspace_id", [firstWorkspaceId, secondWorkspaceId]);
    expect(count).toBe(0);
  });

  test("a link is stored once, never to the note itself, and only within one workspace", async () => {
    const client = anonClient();
    await signInAs(client, first);

    const again = await client
      .from("note_links")
      .insert({ ...pair(firstNotes[0], firstNotes[1]), workspace_id: firstWorkspaceId });
    expect(again.error?.code).toBe("23505");

    const reversed = pair(firstNotes[0], firstNotes[1]);
    const backwards = await client
      .from("note_links")
      .insert({ note_a: reversed.note_b, note_b: reversed.note_a, workspace_id: firstWorkspaceId });
    expect(backwards.error?.code).toBe("23514");

    const self = await client
      .from("note_links")
      .insert({ note_a: firstNotes[2], note_b: firstNotes[2], workspace_id: firstWorkspaceId });
    expect(self.error?.code).toBe("23514");

    // Even with the secret key, a link cannot reach into another workspace.
    const across = await adminClient()
      .from("note_links")
      .insert({ ...pair(firstNotes[2], secondNotes[0]), workspace_id: firstWorkspaceId });
    expect(across.error?.code).toBe("23503");
  });

  test("a second account cannot read, add or remove the first account's links", async () => {
    const client = anonClient();
    await signInAs(client, second);

    const read = await client.from("note_links").select("note_a");
    expect(read.data).toEqual([]);

    const remove = await client.from("note_links").delete().eq("workspace_id", firstWorkspaceId).select();
    expect(remove.data ?? []).toEqual([]);

    const add = await client
      .from("note_links")
      .insert({ ...pair(firstNotes[1], firstNotes[2]), workspace_id: firstWorkspaceId });
    expect(add.error).not.toBeNull();

    // Linking its own note to one of the first account's, from either workspace.
    for (const workspace_id of [firstWorkspaceId, secondWorkspaceId]) {
      const cross = await client.from("note_links").insert({ ...pair(secondNotes[0], firstNotes[0]), workspace_id });
      expect(cross.error).not.toBeNull();
    }

    const change = await client
      .from("note_links")
      .update({ note_b: firstNotes[2] })
      .eq("workspace_id", firstWorkspaceId)
      .select();
    expect(change.data ?? []).toEqual([]);

    const after = await adminClient().from("note_links").select("note_a, note_b").eq("workspace_id", firstWorkspaceId);
    expect(after.data).toEqual([pair(firstNotes[0], firstNotes[1])]);
  });

  test("a signed-out visitor reads no links", async () => {
    const { data } = await anonClient().from("note_links").select("*");
    expect(data ?? []).toEqual([]);
  });

  test("deleting a note removes its links", async () => {
    const admin = adminClient();
    const [lone, other] = await seedNotes(first.id, [
      { title: "Goes away", kind: "idea" },
      { title: "Stays", kind: "idea" },
    ]);
    const link = await admin.from("note_links").insert({ ...pair(lone, other), workspace_id: firstWorkspaceId });
    expect(link.error).toBeNull();

    await admin.from("notes").delete().eq("id", lone);
    const { count } = await admin
      .from("note_links")
      .select("*", { count: "exact", head: true })
      .or(`note_a.eq.${lone},note_b.eq.${lone}`);
    expect(count).toBe(0);
  });
});
