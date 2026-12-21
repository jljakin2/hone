"use server";

import { revalidatePath } from "next/cache";

import { imageBucket, imageLimits } from "@/lib/notes/images";
import { isKind } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { signedInClient, workspaceId } from "@/lib/supabase/signed-in";

import { parseLinkPairs, parseNoteRows } from "./batches";
import { parseEmbedRequest, signEmbeds, type EmbedFile } from "./embeds";
import { exportPageSize, type ExportNote, type ExportVaultFile } from "./export";
import { fileBucket, fileLimits, parseFileRows } from "./files";
import type { AlreadyHere } from "./plan";

export type NotesResult = { notes: number; tags: number } | { error: string };
export type LinksResult = { links: number } | { error: string };
export type FilesResult = { files: number } | { error: string };

/** What is here already, and the workspace a folder's images are sent to. */
export type ImportState = AlreadyHere & { workspace: string };

const unexpected = "That didn't save. Try again.";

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

/** The vault paths, tag names and vault file paths already in the writer's workspace. */
export async function getImportState(): Promise<ImportState> {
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

  const files = await everyPage((from, to) =>
    supabase.from("vault_files").select("source_path").eq("workspace_id", workspace).order("id").range(from, to),
  );

  return {
    workspace,
    paths: notes.flatMap((note) => (note.source_path ? [note.source_path] : [])),
    tags: tags.map((tag) => tag.name),
    files: files.map((file) => file.source_path),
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

/** Records one batch of images already in the bucket. A path already here, in any case, is left alone. */
export async function importFiles(batch: unknown): Promise<FilesResult> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);
  const rows = parseFileRows(batch, workspace);
  if (!rows) return { error: "Those files could not be read." };

  const { data, error } = await supabase.rpc("import_vault_files", { p_workspace_id: workspace, p_files: rows });
  if (error) return { error: unexpected };
  return { files: data };
}

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/**
 * One page of the writer's notes, with what an export writes. Pages follow on
 * from the last note's id, so a note deleted meanwhile cannot make one skipped.
 * A capture with no title goes out under its first line; its images go with
 * signed addresses the browser reads them from.
 */
export async function exportNotes(after: string | null): Promise<{ notes: ExportNote[]; last: string | null }> {
  const supabase = await signedInClient();
  if (after !== null && !(typeof after === "string" && uuid.test(after))) return { notes: [], last: null };

  let query = supabase
    .from("notes")
    .select(
      "id, title, body, kind, in_inbox, source, source_page, source_path, frontmatter, created_at, note_tags(tags(name)), note_images(storage_path, created_at)",
    )
    .eq("workspace_id", await workspaceId(supabase));
  if (after) query = query.gt("id", after);
  const { data, error } = await query.order("id").limit(exportPageSize);
  if (error) throw error;

  const paths = data.flatMap((note) => note.note_images.map((image) => image.storage_path));
  const signed = new Map<string, string>();
  if (paths.length) {
    const result = await supabase.storage.from(imageBucket).createSignedUrls(paths, imageLimits.signedSeconds);
    if (result.error) throw result.error;
    for (const item of result.data) if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
  }

  return {
    notes: data.map((note) => ({
      id: note.id,
      title: noteLabel(note),
      body: note.body,
      kind: isKind(note.kind) ? note.kind : null,
      inInbox: note.in_inbox,
      source: note.source,
      sourcePage: note.source_page,
      sourcePath: note.source_path,
      frontmatter: note.frontmatter,
      createdAt: note.created_at,
      tags: note.note_tags
        .flatMap((row) => (row.tags ? [row.tags.name] : []))
        .sort((a, b) => a.localeCompare(b)),
      images: [...note.note_images]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .flatMap((image) => {
          const url = signed.get(image.storage_path);
          return url ? [{ name: image.storage_path.split("/").pop()!, url }] : [];
        }),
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

/**
 * One page of the images brought in from a vault, each with its path in the
 * vault and a signed address the browser reads its bytes from. A file that
 * could not be signed comes with no address, so the export can list it.
 */
export async function exportFiles(after: string | null): Promise<{ files: ExportVaultFile[]; last: string | null }> {
  const supabase = await signedInClient();
  if (after !== null && !(typeof after === "string" && uuid.test(after))) return { files: [], last: null };

  let query = supabase
    .from("vault_files")
    .select("id, source_path, storage_path")
    .eq("workspace_id", await workspaceId(supabase));
  if (after) query = query.gt("id", after);
  const { data, error } = await query.order("id").limit(exportPageSize);
  if (error) throw error;

  const signed = new Map<string, string>();
  if (data.length) {
    const result = await supabase.storage.from(fileBucket).createSignedUrls(
      data.map((file) => file.storage_path),
      fileLimits.signedSeconds,
    );
    if (result.error) throw result.error;
    for (const item of result.data) if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
  }

  return {
    files: data.map((file) => ({ path: file.source_path, url: signed.get(file.storage_path) ?? null })),
    last: data.length === exportPageSize ? data[data.length - 1].id : null,
  };
}

/**
 * Addresses for the images a note embeds, found as Obsidian finds them from
 * the note's path in the vault, or from the top of the vault for a note that
 * has none. A target not found is left out.
 */
export async function resolveEmbeds(notePath: string | null, targets: string[]): Promise<{ files: EmbedFile[] }> {
  const supabase = await signedInClient();
  const request = parseEmbedRequest(notePath, targets);
  if (!request?.targets.length) return { files: [] };
  const files = await signEmbeds(supabase, await workspaceId(supabase), request.notePath, request.targets);
  return { files };
}
