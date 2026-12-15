"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isKind } from "@/lib/notes/kinds";
import { createClient } from "@/lib/supabase/server";

import { parseLinkPairs, parseNoteRows } from "./batches";
import { exportPageSize, type ExportNote } from "./export";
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

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/**
 * One page of the writer's notes, with what an export writes. Pages follow on
 * from the last note's id, so a note deleted meanwhile cannot make one skipped.
 */
export async function exportNotes(after: string | null): Promise<{ notes: ExportNote[]; last: string | null }> {
  const supabase = await signedInClient();
  if (after !== null && !(typeof after === "string" && uuid.test(after))) return { notes: [], last: null };

  let query = supabase
    .from("notes")
    .select("id, title, body, kind, in_inbox, source, source_path, frontmatter, created_at, note_tags(tags(name))")
    .eq("workspace_id", await workspaceId(supabase));
  if (after) query = query.gt("id", after);
  const { data, error } = await query.order("id").limit(exportPageSize);
  if (error) throw error;

  return {
    notes: data.map((note) => ({
      id: note.id,
      title: note.title,
      body: note.body,
      kind: isKind(note.kind) ? note.kind : null,
      inInbox: note.in_inbox,
      source: note.source,
      sourcePath: note.source_path,
      frontmatter: note.frontmatter,
      createdAt: note.created_at,
      tags: note.note_tags
        .flatMap((row) => (row.tags ? [row.tags.name] : []))
        .sort((a, b) => a.localeCompare(b)),
    })),
    last: data.length === exportPageSize ? data[data.length - 1].id : null,
  };
}

/** Every link in the writer's workspace, as pairs of note ids. */
export async function exportLinks(): Promise<[string, string][]> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);
  const links = await everyPage((from, to) =>
    supabase
      .from("note_links")
      .select("note_a, note_b")
      .eq("workspace_id", workspace)
      .order("note_a")
      .order("note_b")
      .range(from, to),
  );
  return links.map((link) => [link.note_a, link.note_b]);
}

/** Every tag name in the writer's workspace, on a note or not. */
export async function exportTags(): Promise<string[]> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);
  const tags = await everyPage((from, to) =>
    supabase.from("tags").select("name").eq("workspace_id", workspace).order("id").range(from, to),
  );
  return tags.map((tag) => tag.name);
}
