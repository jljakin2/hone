"use server";

import { revalidatePath } from "next/cache";

import type { Json } from "@/lib/supabase/database.types";
import { signedInClient, workspaceId, type Client } from "@/lib/supabase/signed-in";

import { imageBucket } from "./images";
import { primitiveKinds } from "./kinds";
import { firstLine, noteLabel } from "./label";
import { isUuid, parseTagName, titleMax, titlePattern } from "./note-input";
import { getLinkedNotes, listTags, resolveNoteLinks, type Tag } from "./queries";
import { readSnapshots } from "./snapshot";
import type { StoneNote } from "./stones";
import { tagNamed } from "./tag-named";

const unexpected = "That didn't save. Try again.";

function refreshNotes() {
  revalidatePath("/", "layout");
}

/** What a deleted note took with it, handed back so an undo can put it all back. */
export type DeletedNote = { snapshot: Json; images: string[] };

/** The image files a snapshot names. */
function imagesIn(snapshot: Json): string[] {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || !Array.isArray(snapshot.images)) return [];
  return snapshot.images.flatMap((image) =>
    image && typeof image === "object" && !Array.isArray(image) && typeof image.storage_path === "string" ? [image.storage_path] : [],
  );
}

/**
 * Reads what deleting these notes would hand back, for the page to keep before
 * it asks for the delete: an answer that never arrives then takes nothing with
 * it. Notes that are not there are left out.
 */
export async function readNotes(ids: string[]): Promise<{ id: string; note: DeletedNote }[]> {
  if (!Array.isArray(ids) || ids.length > askMax || !ids.every(isUuid)) throw new Error("Not a list of notes.");
  const read = await readSnapshots(await signedInClient(), ids.map((id) => id.toLowerCase()));
  return read.map(({ id, snapshot }) => ({ id, note: { snapshot, images: imagesIn(snapshot) } }));
}

/**
 * Deletes a note in one step, with its tags, links and place in any piece,
 * and hands back what went (decision 0016). Its image files stay until the
 * undo has run out. The page that asked is left as it is; it shows the note
 * gone itself.
 */
export async function deleteNote(id: string): Promise<{ error?: string; deleted?: DeletedNote }> {
  if (!isUuid(id)) return { error: "That didn't delete. Try again." };
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("delete_note", { note: id.toLowerCase() });
  if (error || !data) return { error: "That didn't delete. Try again." };
  return { deleted: { snapshot: data, images: imagesIn(data) } };
}

// More than a page asks for at once, so one request cannot run without end.
const askMax = 100;

/**
 * Deletes several notes, one after another, so what each hands back holds
 * what was still there when it went. The first that will not go stops the rest.
 */
export async function deleteNotes(ids: string[]): Promise<{ deleted: { id: string; note: DeletedNote }[]; stopped?: true }> {
  if (!Array.isArray(ids) || ids.length > askMax) return { deleted: [], stopped: true };
  const deleted: { id: string; note: DeletedNote }[] = [];
  for (const id of ids) {
    const result = await deleteNote(id);
    if (!result.deleted) return { deleted, stopped: true };
    deleted.push({ id, note: result.deleted });
  }
  return { deleted };
}

/** Puts back notes in the order given, the last deleted first, so their links to each other come back too. Says how many did, up to the first that would not. */
export async function restoreNotes(snapshots: Json[]): Promise<{ restored: number }> {
  if (!Array.isArray(snapshots) || snapshots.length > askMax) return { restored: 0 };
  let restored = 0;
  for (const snapshot of snapshots) {
    if ((await restoreNote(snapshot)).error) break;
    restored += 1;
  }
  return { restored };
}

/** Which of these notes there are now, for a page that kept what was deleted and cannot tell what has come back since. */
export async function notesHere(ids: string[]): Promise<string[]> {
  if (!Array.isArray(ids) || ids.length > askMax || !ids.every(isUuid)) throw new Error("Not a list of notes.");
  const { data, error } = await (await signedInClient()).from("notes").select("id").in("id", ids);
  if (error) throw error;
  return data.map((note) => note.id);
}

/** Puts back a note deleteNote took, all of it or none of it. */
export async function restoreNote(snapshot: Json): Promise<{ error?: string }> {
  const supabase = await signedInClient();
  const { error } = await supabase.rpc("restore_note", { snapshot });
  if (error) return { error: "That didn't come back. Try again." };
  return {};
}

/**
 * Removes the image files of a note whose undo has run out. Only files in the
 * writer's own workspace, under that note, and only once the note is gone.
 */
export async function dropNoteImages(noteId: string, paths: string[]): Promise<void> {
  if (!isUuid(noteId) || !Array.isArray(paths) || !paths.length) return;
  const supabase = await signedInClient();
  const id = noteId.toLowerCase();
  const [note, workspace] = await Promise.all([
    supabase.from("notes").select("id").eq("id", id).maybeSingle(),
    workspaceId(supabase),
  ]);
  if (note.error || note.data) return;
  const folder = `${workspace}/${id}/`;
  const mine = paths.filter((path) => typeof path === "string" && path.startsWith(folder) && !path.includes(".."));
  if (mine.length) await supabase.storage.from(imageBucket).remove(mine);
}

/**
 * Changes a primitive's kind from a list, as the kind on its own page does.
 * Nothing else of the note is touched, its date included: a kind is for
 * finding the note, not a change to its words, so the row stays where it is.
 */
export async function setKind(id: string, kind: string): Promise<{ error?: string }> {
  const to = primitiveKinds.find((one) => one === kind);
  if (!isUuid(id) || !to) return { error: unexpected };
  const supabase = await signedInClient();
  const { data, error } = await supabase
    .from("notes")
    .update({ kind: to })
    .eq("id", id.toLowerCase())
    .eq("in_inbox", false)
    .in("kind", [...primitiveKinds])
    .select("id");
  if (error || !data.length) return { error: unexpected };
  refreshNotes();
  return {};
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

/** Makes a new tag in the note's workspace and puts it on the note. */
export async function createTag(noteId: string, rawName: string): Promise<TagResult> {
  const name = parseTagName(rawName);
  if (!isUuid(noteId) || !name) return { error: "Tags need a name under 60 characters." };

  const supabase = await signedInClient();
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };
  const workspace = note.data.workspace_id;

  const tag = await tagNamed(supabase, workspace, name);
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

// As many ids as an address can hold.
const idsPerRead = 100;

function* hundreds(ids: string[]) {
  for (let at = 0; at < ids.length; at += idsPerRead) yield ids.slice(at, at + idsPerRead);
}

const idsOf = (ids: unknown): string[] =>
  Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string" && isUuid(id)).map((id) => id.toLowerCase()))].slice(0, 5000) : [];

/** Puts one tag on several notes, and essays written in Hone, made if it is only a name yet. Those that have it keep it. */
export async function tagNotes(rawIds: string[], which: { id: string } | { name: string }, rawPieceIds: string[] = []): Promise<TagResult> {
  const ids = idsOf(rawIds);
  const pieceIds = idsOf(rawPieceIds);
  const name = "name" in which ? parseTagName(which.name) : null;
  if ("name" in which && !name) return { error: "Tags need a name under 60 characters." };
  if (!(ids.length + pieceIds.length) || ("id" in which && !isUuid(which.id))) return { error: unexpected };

  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);
  const tag = "id" in which ? { id: which.id, name: "" } : await tagNamed(supabase, workspace, name!);
  if (!tag) return { error: unexpected };
  for (const some of hundreds(ids)) {
    const { error } = await supabase
      .from("note_tags")
      .upsert(some.map((note_id) => ({ note_id, tag_id: tag.id, workspace_id: workspace })), { onConflict: "note_id,tag_id", ignoreDuplicates: true });
    if (error) return { error: unexpected };
  }
  for (const some of hundreds(pieceIds)) {
    const { error } = await supabase
      .from("piece_tags")
      .upsert(some.map((piece_id) => ({ piece_id, tag_id: tag.id, workspace_id: workspace })), { onConflict: "piece_id,tag_id", ignoreDuplicates: true });
    if (error) return { error: unexpected };
  }
  refreshNotes();
  return { tag };
}

/** Takes one tag off several notes, and essays written in Hone. */
export async function untagNotes(rawIds: string[], tagId: string, rawPieceIds: string[] = []): Promise<TagResult> {
  const ids = idsOf(rawIds);
  const pieceIds = idsOf(rawPieceIds);
  if (!(ids.length + pieceIds.length) || !isUuid(tagId)) return { error: unexpected };
  const supabase = await signedInClient();
  for (const some of hundreds(ids)) {
    const { error } = await supabase.from("note_tags").delete().eq("tag_id", tagId).in("note_id", some);
    if (error) return { error: unexpected };
  }
  for (const some of hundreds(pieceIds)) {
    const { error } = await supabase.from("piece_tags").delete().eq("tag_id", tagId).in("piece_id", some);
    if (error) return { error: unexpected };
  }
  refreshNotes();
  return {};
}

/** Every tag the writer has, and those on each of these notes: for a list that does not hold them, such as the inbox. */
export async function readTags(rawIds: string[]): Promise<{ tags: Tag[]; on: Record<string, Tag[]> }> {
  const supabase = await signedInClient();
  const tags = await listTags(supabase);
  const on: Record<string, Tag[]> = {};
  for (const some of hundreds(idsOf(rawIds))) {
    const { data, error } = await supabase.from("note_tags").select("note_id, tag_id").in("note_id", some);
    if (error) throw error;
    for (const { note_id, tag_id } of data) {
      const tag = tags.find((one) => one.id === tag_id);
      if (tag) (on[note_id] ??= []).push(tag);
    }
  }
  return { tags, on };
}

export type LinkResult = { error?: string };

/** When a link was made and whether an import made it: kept through an undo, since Home counts the links the writer made each day. */
export type LinkMade = { created_at: string; imported: boolean };

/**
 * A link has no direction, so each pair is stored once, smaller id first.
 * Lower case ids sort as Postgres sorts uuids.
 */
function linkPair(noteId: string, otherId: string) {
  const [one, other] = [noteId.toLowerCase(), otherId.toLowerCase()];
  return one < other ? { note_a: one, note_b: other } : { note_a: other, note_b: one };
}

/** `quietly` leaves the page that asked as it is: it shows the change itself, and reading it again would hold up the next one. `made` puts back a link unlinkNotes took. */
export async function linkNotes(noteId: string, otherId: string, quietly = false, made?: LinkMade): Promise<LinkResult & { already?: true }> {
  if (!isUuid(noteId) || !isUuid(otherId) || noteId.toLowerCase() === otherId.toLowerCase()) {
    return { error: unexpected };
  }

  const supabase = await signedInClient();
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };

  const { error } = await supabase
    .from("note_links")
    .insert({ ...linkPair(noteId, otherId), workspace_id: note.data.workspace_id, ...(made && { created_at: made.created_at, imported: made.imported }) });
  // 23505: the notes are already linked, which is what was asked for.
  if (error && error.code !== "23505") return { error: unexpected };

  if (!quietly) refreshNotes();
  return error ? { already: true } : {};
}

export async function unlinkNotes(noteId: string, otherId: string, quietly = false): Promise<LinkResult & { made?: LinkMade }> {
  if (!isUuid(noteId) || !isUuid(otherId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { note_a, note_b } = linkPair(noteId, otherId);
  const { data, error } = await supabase.from("note_links").delete().eq("note_a", note_a).eq("note_b", note_b).select("created_at, imported").maybeSingle();
  if (error) return { error: unexpected };

  if (!quietly) refreshNotes();
  return data ? { made: data } : {};
}

const findMax = 8;

// A capture's first line, as `firstLine` reads it: past blank lines and a
// heading, list or quote marker, then what was typed, as written.
const firstLineMatching = (typed: string) =>
  `^[[:space:]]*(#{1,6}[[:space:]]+|[-*+][[:space:]]+|>[[:space:]]*)?[^\n]*${typed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;

/** Which of the writer's notes the links just typed name, for the page to draw each as a link to its note or as one that names none. */
export async function findLinkedNotes(rawKeys: string[]): Promise<Record<string, string | null>> {
  if (!Array.isArray(rawKeys)) return {};
  const keys = rawKeys.filter((key): key is string => typeof key === "string" && key.length > 0 && key.length <= titleMax).slice(0, 200);
  return resolveNoteLinks(await signedInClient(), keys);
}

/**
 * The writer's own notes whose title holds what they typed, and captures with
 * no title whose first line does, leaving out this note and the notes already
 * linked to it. Nothing here suggests a note the writer did not ask for.
 */
export async function findNotesToLink(rawNoteId: string, rawQuery: string): Promise<{ notes: StoneNote[] }> {
  const query = rawQuery.trim().slice(0, titleMax);
  if (!isUuid(rawNoteId) || !query) return { notes: [] };
  const noteId = rawNoteId.toLowerCase();

  const supabase = await signedInClient();
  const linked = await getLinkedNotes(supabase, noteId);
  return { notes: await findByTitle(supabase, query, [noteId, ...linked.map((note) => note.id)]) };
}

/** As findNotesToLink, for an essay written in Hone. */
export async function findNotesForPiece(rawPieceId: string, rawQuery: string): Promise<{ notes: StoneNote[] }> {
  const query = rawQuery.trim().slice(0, titleMax);
  if (!isUuid(rawPieceId) || !query) return { notes: [] };
  const supabase = await signedInClient();
  const linked = await supabase.from("piece_links").select("note_id").eq("piece_id", rawPieceId);
  if (linked.error) throw linked.error;
  return { notes: await findByTitle(supabase, query, [rawPieceId, ...linked.data.map((link) => link.note_id)]) };
}

async function findByTitle(supabase: Client, query: string, without: string[]): Promise<StoneNote[]> {
  const leaveOut = `(${without.join(",")})`;
  const pattern = titlePattern(query);
  const [titled, untitled] = await Promise.all([
    supabase.from("notes").select("id, title, kind, source_type").not("id", "in", leaveOut).ilike("title", pattern).order("title").limit(findMax),
    supabase
      .from("notes")
      .select("id, title, body, kind, source_type")
      .not("id", "in", leaveOut)
      .eq("title", "")
      .filter("body", "imatch", firstLineMatching(query))
      .order("created_at", { ascending: false })
      .limit(findMax),
  ]);
  if (titled.error) throw titled.error;
  if (untitled.error) throw untitled.error;

  const typed = query.toLowerCase();
  const byFirstLine = untitled.data
    .filter((note) => firstLine(note.body).toLowerCase().includes(typed))
    .map((note) => ({ id: note.id, title: noteLabel(note) }));
  return [...titled.data, ...byFirstLine].sort((a, b) => a.title.localeCompare(b.title)).slice(0, findMax);
}

/** Never offers one note on another's page again. */
export async function dismissLink(noteId: string, otherId: string): Promise<LinkResult> {
  if (!isUuid(noteId) || !isUuid(otherId)) return { error: unexpected };

  const supabase = await signedInClient();
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };

  const { error } = await supabase
    .from("link_dismissals")
    .insert({ note_id: noteId, dismissed_id: otherId, workspace_id: note.data.workspace_id });
  // 23505: it is dismissed already, as in another tab.
  return error && error.code !== "23505" ? { error: unexpected } : {};
}

/** Takes back a dismissal. */
export async function undoDismissLink(noteId: string, otherId: string): Promise<LinkResult> {
  if (!isUuid(noteId) || !isUuid(otherId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.from("link_dismissals").delete().eq("note_id", noteId).eq("dismissed_id", otherId);
  return error ? { error: unexpected } : {};
}

/** Takes a primitive with no links out of "Not linked yet": it is to stay without them (decision 0058). */
export async function leaveUnlinked(noteId: string, quietly = false): Promise<LinkResult> {
  if (!isUuid(noteId)) return { error: unexpected };

  const supabase = await signedInClient();
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).single();
  if (note.error) return { error: unexpected };

  const { error } = await supabase.from("notes_left_unlinked").insert({ note_id: noteId, workspace_id: note.data.workspace_id });
  // 23505: it is left unlinked already, as in another tab.
  if (error && error.code !== "23505") return { error: unexpected };

  if (!quietly) refreshNotes();
  return {};
}

/** Puts one left unlinked back on the list. */
export async function putBackUnlinked(noteId: string, quietly = false): Promise<LinkResult> {
  if (!isUuid(noteId)) return { error: unexpected };

  const supabase = await signedInClient();
  const { error } = await supabase.from("notes_left_unlinked").delete().eq("note_id", noteId);
  if (error) return { error: unexpected };

  if (!quietly) refreshNotes();
  return {};
}
