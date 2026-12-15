"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

import { parseLinkPairs, parseNoteRows } from "./batches";
import type { AlreadyHere } from "./plan";

export type NotesResult = { notes: number; tags: number } | { error: string };
export type LinksResult = { links: number } | { error: string };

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

// The API returns at most 1,000 rows per request.
const pageSize = 1000;

async function everyPage<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await read(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}

/** The vault paths and tag names already in the writer's workspace. */
export async function getImportState(): Promise<AlreadyHere> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);

  const notes = await everyPage((from, to) =>
    supabase
      .from("notes")
      .select("source_path")
      .eq("workspace_id", workspace)
      .not("source_path", "is", null)
      .order("id")
      .range(from, to),
  );
  const tags = await everyPage((from, to) =>
    supabase.from("tags").select("name").eq("workspace_id", workspace).order("id").range(from, to),
  );

  return {
    paths: notes.flatMap((note) => (note.source_path ? [note.source_path] : [])),
    tags: tags.map((tag) => tag.name),
  };
}

/** Adds one batch of notes with their tags. A path already here is left alone. */
export async function importNotes(batch: unknown): Promise<NotesResult> {
  const supabase = await signedInClient();
  const rows = parseNoteRows(batch);
  if (!rows) return { error: "Those notes could not be read." };

  const { data, error } = await supabase.rpc("import_vault_notes", {
    p_workspace_id: await workspaceId(supabase),
    p_notes: rows,
  });
  if (error) return { error: unexpected };

  revalidatePath("/", "layout");
  const added = data as { notes: number; tags: number };
  return { notes: added.notes, tags: added.tags };
}

/** Links pairs of imported notes, named by their paths in the vault. */
export async function importLinks(batch: unknown): Promise<LinksResult> {
  const supabase = await signedInClient();
  const pairs = parseLinkPairs(batch);
  if (!pairs) return { error: "Those links could not be read." };

  const { data, error } = await supabase.rpc("import_vault_links", {
    p_workspace_id: await workspaceId(supabase),
    p_links: pairs,
  });
  if (error) return { error: unexpected };

  revalidatePath("/", "layout");
  return { links: data };
}
