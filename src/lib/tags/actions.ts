"use server";

import { revalidatePath } from "next/cache";

import { isUuid, parseTagName } from "@/lib/notes/note-input";
import type { Json } from "@/lib/supabase/database.types";
import { signedInClient, workspaceId, type Client } from "@/lib/supabase/signed-in";

import { nameProblem } from "./names";
import type { CountedTag } from "./queries";

// Each change to a tag is one database function, so it happens whole or not
// at all (decision 0044). Row-level security decides which tags it reaches.

const unexpected = "That didn't save. Try again.";

function refresh() {
  revalidatePath("/", "layout");
}

/** A tag of the same name, in any case, is the same tag. */
async function findTag(supabase: Client, name: string) {
  const { data, error } = await supabase
    .from("tags")
    .select("id, name")
    // ilike reads % and _ as wildcards, and PostgREST reads * as %, so the exact name is checked below.
    .ilike("name", name.replace(/[\\%_]/g, "\\$&"));
  if (error) return null;
  return data.find((tag) => tag.name.toLowerCase() === name.toLowerCase()) ?? null;
}

export type CreateResult = { tag: CountedTag } | { error: string; existing?: string };

/** Makes a tag on nothing yet. A name already taken says which tag has it. */
export async function createTag(rawName: string): Promise<CreateResult> {
  const name = parseTagName(rawName);
  if (!name) return { error: nameProblem(rawName) ?? unexpected };
  const supabase = await signedInClient();
  const created = await supabase
    .from("tags")
    .insert({ workspace_id: await workspaceId(supabase), name })
    .select("id, name")
    .single();
  if (created.error?.code === "23505") {
    const taken = await findTag(supabase, name);
    return { error: `“${taken?.name ?? name}” is already a tag.`, existing: taken?.id };
  }
  if (created.error) return { error: unexpected };
  refresh();
  return { tag: { ...created.data, items: 0, filePath: null, fileHasText: false } };
}

export type RenameResult =
  | { name: string; filePath: string | null }
  /** Another tag has the name: the page offers to merge into it. */
  | { taken: { id: string; name: string } }
  | { error: string };

/** Renames a tag, and the vault file it came from with it. */
export async function renameTag(id: string, rawName: string): Promise<RenameResult> {
  const name = parseTagName(rawName);
  if (!isUuid(id)) return { error: unexpected };
  if (!name) return { error: nameProblem(rawName) ?? unexpected };
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("rename_tag", { p_tag: id.toLowerCase(), p_name: name });
  if (error?.code === "23505") {
    const taken = await findTag(supabase, name);
    return taken ? { taken } : { error: unexpected };
  }
  if (error?.code === "HT001") {
    return { error: "This tag has a file in your vault, and a file’s name can’t hold / \\ : * ? \" < > | [ ] # ^ or start or end with a dot." };
  }
  if (error?.code === "HT002") return { error: "Another file in your vault already has that name." };
  if (error?.code === "P0002") return { error: "That tag is gone. Reload to see what is here." };
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return { error: unexpected };
  refresh();
  return { name: typeof data.name === "string" ? data.name : name, filePath: typeof data.file === "string" ? data.file : null };
}

/** How many items carry both tags, so a merge can say what it will do before it does it. */
export async function countInCommon(sourceId: string, targetId: string): Promise<number | null> {
  if (!isUuid(sourceId) || !isUuid(targetId)) return null;
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("tags_in_common", {
    p_source: sourceId.toLowerCase(),
    p_target: targetId.toLowerCase(),
  });
  return error ? null : data;
}

export type MergeResult =
  | {
      /** Items that took the tag merged into. */
      moved: number;
      /** Items that carried both, and still carry the one. */
      already: number;
      /** Items the tag merged into is on now. */
      items: number;
      /** What became of the merged tag's vault file. */
      file: "renamed" | "dropped" | "kept" | null;
      /** What undoMerge takes to put it all back. */
      undo: string | null;
    }
  | { error: string };

/** Merges one tag into another: every item keeps one tag, and the first tag goes. */
export async function mergeTags(sourceId: string, targetId: string): Promise<MergeResult> {
  if (!isUuid(sourceId) || !isUuid(targetId)) return { error: unexpected };
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("merge_tags", {
    p_source: sourceId.toLowerCase(),
    p_target: targetId.toLowerCase(),
  });
  if (error?.code === "P0002") return { error: "One of those tags is gone. Reload to see what is here." };
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return { error: "That didn't merge. Try again." };
  refresh();
  const count = (value: Json | undefined) => (typeof value === "number" ? value : 0);
  const file = data.file;
  return {
    moved: count(data.moved),
    already: count(data.already),
    items: count(data.items),
    file: file === "renamed" || file === "dropped" || file === "kept" ? file : null,
    undo: typeof data.undo === "string" ? data.undo : null,
  };
}

/** A note that was edited after a merge, where the undo had to leave a link as the merge made it. */
export type KeptNote = { id: string | null; title: string };

/**
 * Takes a merge back: the merged tag, the items it was on, its vault file and
 * the links the merge rewrote. `kept` names the texts edited since, where a
 * link could not be put back.
 */
export async function undoMerge(undo: string): Promise<{ error?: string; kept?: KeptNote[] }> {
  const gone = "That merge can no longer be undone.";
  if (!isUuid(undo)) return { error: "That didn't come back. Try again." };
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("undo_merge", { p_undo: undo.toLowerCase() });
  if (error?.code === "23505") return { error: "Another tag has taken that name since, so the merge stays." };
  if (error?.code === "P0002") return { error: gone };
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return { error: "That didn't come back. Try again." };
  if (data.expired) return { error: gone };
  refresh();
  const kept = Array.isArray(data.kept) ? data.kept : [];
  return {
    kept: kept.flatMap((one) =>
      one && typeof one === "object" && !Array.isArray(one) && typeof one.title === "string"
        ? [{ id: one.in === "notes" && typeof one.id === "string" ? one.id : null, title: one.title }]
        : [],
    ),
  };
}

/** Deletes a tag in one step and hands back what went, so an undo can put it all back. */
export async function deleteTag(id: string): Promise<{ snapshot: Json } | { error: string }> {
  if (!isUuid(id)) return { error: "That didn't delete. Try again." };
  const supabase = await signedInClient();
  const { data, error } = await supabase.rpc("delete_tag", { p_tag: id.toLowerCase() });
  if (error || !data) return { error: "That didn't delete. Try again." };
  refresh();
  return { snapshot: data };
}

/** Puts back a tag deleteTag took, on every item that is still here. */
export async function restoreTag(snapshot: Json): Promise<{ error?: string }> {
  const supabase = await signedInClient();
  const { error } = await supabase.rpc("restore_tag", { snapshot });
  if (error?.code === "23505") return { error: "Another tag has taken that name since, so it didn't come back." };
  if (error) return { error: "That didn't come back. Try again." };
  refresh();
  return {};
}
