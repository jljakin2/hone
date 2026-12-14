"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import { isUuid, parseNoteForm, parseTagName, titleMax } from "./note-input";
import { getLinkedNotes } from "./queries";
import type { StoneNote } from "./stones";

export type SaveState = { error?: string; saved?: "saved" | "filed" };

const unexpected = "That didn't save. Try again.";

type Client = Awaited<ReturnType<typeof createClient>>;

// Server actions can be called by anyone with a POST, so each one checks for
// a session. Row-level security decides which rows the person can touch.
async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/sign-in");
  return supabase;
}

async function workspaceId(supabase: Client) {
  const { data, error } = await supabase.from("workspaces").select("id").limit(1).single();
  if (error) throw error;
  return data.id;
}

function refreshNotes() {
  revalidatePath("/", "layout");
}

/** The inbox: a title and nothing else, for a note made in a hurry. */
export async function captureNote(_state: SaveState, formData: FormData): Promise<SaveState> {
  const title = formData.get("title");
  if (typeof title !== "string" || !title.trim()) return { error: "Write something first." };
  if (title.trim().length > titleMax) return { error: `Keep the title under ${titleMax} characters.` };

  const supabase = await signedInClient();
  const { error } = await supabase
    .from("notes")
    .insert({ workspace_id: await workspaceId(supabase), title: title.trim(), in_inbox: true });
  if (error) return { error: unexpected };

  refreshNotes();
  return {};
}

export async function createNote(_state: SaveState, formData: FormData): Promise<SaveState> {
  const parsed = parseNoteForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  if (!parsed.note.kind) return { error: "Pick a kind." };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("notes")
    .insert({ ...parsed.note, workspace_id: await workspaceId(supabase), in_inbox: false })
    .select("id")
    .single();
  if (error) return { error: unexpected };

  refreshNotes();
  redirect(`/notes/${data.id}`);
}

/** Saves the note. With `intent=file`, also moves it from the inbox to Notecards. */
export async function updateNote(
  id: string,
  _state: SaveState,
  formData: FormData,
): Promise<SaveState> {
  if (!isUuid(id)) return { error: unexpected };
  const parsed = parseNoteForm(formData);
  if (!parsed.ok) return { error: parsed.error };

  const file = formData.get("intent") === "file";
  const inInbox = formData.get("in_inbox") === "true" && !file;
  if (!inInbox && !parsed.note.kind) return { error: "Pick a kind." };

  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("notes")
    .update({ ...parsed.note, in_inbox: inInbox, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error || !data.length) return { error: unexpected };

  refreshNotes();
  return { saved: file ? "filed" : "saved" };
}

export async function deleteNote(id: string, returnTo: "/inbox" | "/notecards") {
  if (!isUuid(id)) throw new Error("Not a note id.");
  const supabase = await signedInClient();
  const { error } = await supabase.from("notes").delete().eq("id", id);
  if (error) throw error;

  refreshNotes();
  redirect(returnTo === "/inbox" ? "/inbox" : "/notecards");
}

export type TagResult = { error?: string; tag?: { id: string; name: string } };

async function tagNote(supabase: Client, noteId: string, tagId: string): Promise<TagResult> {
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };

  const { error } = await supabase
    .from("note_tags")
    .insert({ note_id: noteId, tag_id: tagId, workspace_id: note.data.workspace_id });
  // 23505: the note already has this tag, which is what was asked for.
  if (error && error.code !== "23505") return { error: unexpected };

  refreshNotes();
  return {};
}

export async function addTag(noteId: string, tagId: string): Promise<TagResult> {
  if (!isUuid(noteId) || !isUuid(tagId)) return { error: unexpected };
  return tagNote(await signedInClient(), noteId, tagId);
}

/** A tag of the same name, in any case, is the same tag. */
async function findTag(supabase: Client, workspace: string, name: string) {
  const { data, error } = await supabase
    .from("tags")
    .select("id, name")
    .eq("workspace_id", workspace)
    // ilike reads % and _ as wildcards. PostgREST also reads * as %, and has
    // no escape for it, so the exact name is checked below.
    .ilike("name", name.replace(/[\\%_]/g, "\\$&"));
  if (error) return { error };
  return { tag: data.find((tag) => tag.name.toLowerCase() === name.toLowerCase()) };
}

/** Makes a new tag in the note's workspace and puts it on the note. */
export async function createTag(noteId: string, rawName: string): Promise<TagResult> {
  const name = parseTagName(rawName);
  if (!isUuid(noteId) || !name) return { error: "Tags need a name under 60 characters." };

  const supabase = await signedInClient();
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };
  const workspace = note.data.workspace_id;

  let found = await findTag(supabase, workspace, name);
  if (found.error) return { error: unexpected };
  let tag = found.tag;
  if (!tag) {
    const created = await supabase.from("tags").insert({ workspace_id: workspace, name }).select("id, name").single();
    // 23505: the same name was made a moment ago, perhaps in another tab.
    if (created.error?.code === "23505") {
      found = await findTag(supabase, workspace, name);
      if (found.error) return { error: unexpected };
      tag = found.tag;
    } else if (!created.error) {
      tag = created.data;
    }
  }
  if (!tag) return { error: unexpected };

  const result = await tagNote(supabase, noteId, tag.id);
  return result.error ? result : { tag };
}

export async function removeTag(noteId: string, tagId: string): Promise<TagResult> {
  if (!isUuid(noteId) || !isUuid(tagId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.from("note_tags").delete().eq("note_id", noteId).eq("tag_id", tagId);
  if (error) return { error: unexpected };

  refreshNotes();
  return {};
}

export type LinkResult = { error?: string };

/**
 * A link has no direction, so each pair is stored once, smaller id first.
 * Lower case ids sort as Postgres sorts uuids.
 */
function linkPair(noteId: string, otherId: string) {
  const [one, other] = [noteId.toLowerCase(), otherId.toLowerCase()];
  return one < other ? { note_a: one, note_b: other } : { note_a: other, note_b: one };
}

export async function linkNotes(noteId: string, otherId: string): Promise<LinkResult> {
  if (!isUuid(noteId) || !isUuid(otherId) || noteId.toLowerCase() === otherId.toLowerCase()) {
    return { error: unexpected };
  }

  const supabase = await signedInClient();
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };

  const { error } = await supabase
    .from("note_links")
    .insert({ ...linkPair(noteId, otherId), workspace_id: note.data.workspace_id });
  // 23505: the notes are already linked, which is what was asked for.
  if (error && error.code !== "23505") return { error: unexpected };

  refreshNotes();
  return {};
}

export async function unlinkNotes(noteId: string, otherId: string): Promise<LinkResult> {
  if (!isUuid(noteId) || !isUuid(otherId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { note_a, note_b } = linkPair(noteId, otherId);
  const { error } = await supabase.from("note_links").delete().eq("note_a", note_a).eq("note_b", note_b);
  if (error) return { error: unexpected };

  refreshNotes();
  return {};
}

const findMax = 8;

/**
 * The writer's own notes whose title holds what they typed, leaving out this
 * note and the notes already linked to it. Nothing here suggests a note the
 * writer did not ask for.
 */
export async function findNotesToLink(rawNoteId: string, rawQuery: string): Promise<{ notes: StoneNote[] }> {
  const query = rawQuery.trim().slice(0, titleMax);
  if (!isUuid(rawNoteId) || !query) return { notes: [] };
  const noteId = rawNoteId.toLowerCase();

  const supabase = await signedInClient();
  const linked = await getLinkedNotes(supabase, noteId);
  const { data, error } = await supabase
    .from("notes")
    .select("id, title")
    .not("id", "in", `(${[noteId, ...linked.map((note) => note.id)].join(",")})`)
    // PostgREST reads * as %, with no escape for it, so a typed * stands for
    // any one character instead.
    .ilike("title", `%${query.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`)
    .order("title")
    .limit(findMax);
  if (error) throw error;
  return { notes: data };
}
