import { adminClient } from "./accounts";

// Seeding goes through the secret key so a test can set up a workspace
// without clicking through the app. Rows go when the account is deleted.

export async function workspaceIdOf(accountId: string): Promise<string> {
  const { data, error } = await adminClient()
    .from("workspaces")
    .select("id")
    .eq("created_by", accountId)
    .single();
  if (error) throw error;
  return data.id;
}

type SeedNote = {
  title: string;
  kind?: string;
  body?: string;
  source?: string;
  sourcePage?: string;
  inInbox?: boolean;
  tags?: string[];
};

export async function seedNotes(accountId: string, notes: SeedNote[]) {
  const admin = adminClient();
  const workspaceId = await workspaceIdOf(accountId);

  const tagNames = [...new Set(notes.flatMap((n) => n.tags ?? []))];
  const tagIds = new Map<string, string>();
  if (tagNames.length) {
    const { data, error } = await admin
      .from("tags")
      .insert(tagNames.map((name) => ({ workspace_id: workspaceId, name })))
      .select("id, name");
    if (error) throw error;
    for (const tag of data) tagIds.set(tag.name, tag.id);
  }

  const ids: string[] = [];
  for (const note of notes) {
    const { data, error } = await admin
      .from("notes")
      .insert({
        workspace_id: workspaceId,
        created_by: accountId,
        title: note.title,
        kind: note.kind ?? null,
        body: note.body ?? "",
        source: note.source ?? null,
        source_page: note.sourcePage ?? null,
        in_inbox: note.inInbox ?? false,
      })
      .select("id")
      .single();
    if (error) throw error;
    ids.push(data.id);

    if (note.tags?.length) {
      const link = await admin.from("note_tags").insert(
        note.tags.map((name) => ({
          note_id: data.id,
          tag_id: tagIds.get(name)!,
          workspace_id: workspaceId,
        })),
      );
      if (link.error) throw link.error;
    }
  }
  return ids;
}

export async function tagsOfNote(noteId: string): Promise<string[]> {
  const { data, error } = await adminClient()
    .from("note_tags")
    .select("tags(name)")
    .eq("note_id", noteId);
  if (error) throw error;
  // One tag per row; flatMap reads it whether the client types it as a row or a list.
  return data.flatMap((row) => row.tags).map((tag) => tag.name).sort();
}

/** Links each pair of notes, stored once with the smaller id first, as the app does. */
export async function seedLinks(accountId: string, pairs: [string, string][]) {
  const workspaceId = await workspaceIdOf(accountId);
  const { error } = await adminClient()
    .from("note_links")
    .insert(
      pairs.map(([one, other]) =>
        one < other
          ? { note_a: one, note_b: other, workspace_id: workspaceId }
          : { note_a: other, note_b: one, workspace_id: workspaceId },
      ),
    );
  if (error) throw error;
}

/** The ids of the notes linked to a note, read past row-level security. */
export async function linksOf(noteId: string): Promise<string[]> {
  const { data, error } = await adminClient()
    .from("note_links")
    .select("note_a, note_b")
    .or(`note_a.eq.${noteId},note_b.eq.${noteId}`);
  if (error) throw error;
  return data.map((link) => (link.note_a === noteId ? link.note_b : link.note_a)).sort();
}
