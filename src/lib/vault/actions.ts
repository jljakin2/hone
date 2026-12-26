"use server";

import { revalidatePath } from "next/cache";

import { imageBucket, imageLimits } from "@/lib/notes/images";
import { isKind, isSourceType } from "@/lib/notes/kinds";
import { noteLabel } from "@/lib/notes/label";
import { everyPage } from "@/lib/supabase/every-page";
import { signedInClient, workspaceId, type Client } from "@/lib/supabase/signed-in";

import { parseLinkPairs, parseNoteRows, parseSourceRows, parseTextRows } from "./batches";
import { shapeOf } from "./scaffold";
import { parseEmbedRequest, signEmbeds, type EmbedFile } from "./embeds";
import { exportPageSize, type ExportNote, type ExportText, type ExportVaultFile } from "./export";
import { fileBucket, fileLimits, parseFileRows } from "./files";
import type { AlreadyHere } from "./plan";
import { planResort, readSources, type StoredNote } from "./resort";
import { shelfOf } from "./shelf";
import { countShelves, type ShelfCounts } from "./shelf-counts";

export type NotesResult = { notes: number; tags: number } | { error: string };
export type TextsResult = { texts: number; tags: number } | { error: string };
export type LinksResult = { links: number } | { error: string };
export type FilesResult = { files: number } | { error: string };

/** What is here already, and the workspace a folder's images are sent to. */
export type ImportState = AlreadyHere & { workspace: string };

const unexpected = "That didn't save. Try again.";

/** Where the vault's tag files and templates sat. */
async function textPaths(supabase: Client, workspace: string): Promise<string[]> {
  const texts = await everyPage((from, to) =>
    supabase.from("vault_texts").select("source_path").eq("workspace_id", workspace).order("id").range(from, to),
  );
  return texts.map((text) => text.source_path);
}

/** The vault paths, tag names and vault file paths already in the writer's workspace. */
export async function getImportState(): Promise<ImportState> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);

  const notes = await everyPage((from, to) =>
    supabase
      .from("notes")
      .select("id, source_path, source, source_id")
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
  const texts = await textPaths(supabase, workspace);
  const linked = await everyPage((from, to) =>
    supabase.from("note_links").select("note_a, note_b").eq("workspace_id", workspace).order("note_a").order("note_b").range(from, to),
  );
  const pathOf = new Map(notes.map((note) => [note.id, note.source_path]));

  return {
    workspace,
    // Links between two files of a vault, by their paths: a link to a note made in Hone is not the vault's.
    links: linked.flatMap(({ note_a, note_b }): [string, string][] => {
      const [a, b] = [pathOf.get(note_a), pathOf.get(note_b)];
      return a && b ? [[a, b]] : [];
    }),
    paths: [...notes.flatMap((note) => (note.source_path ? [note.source_path] : [])), ...texts],
    tags: tags.map((tag) => tag.name),
    files: files.map((file) => file.source_path),
    unmatched: notes.flatMap(({ source_path, source, source_id }): [string, string][] =>
      source_path && source && !source_id ? [[source_path, source]] : [],
    ),
  };
}

/** Adds one batch of notes with their tags. A path already here is left alone. */
export async function importNotes(batch: unknown): Promise<NotesResult> {
  const supabase = await signedInClient();
  const rows = parseNoteRows(batch);
  if (!rows) return { error: "Those files could not be read." };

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

/** Keeps one batch of tag files and templates, and makes each tag file's tag. */
export async function importTexts(batch: unknown): Promise<TextsResult> {
  const supabase = await signedInClient();
  const rows = parseTextRows(batch);
  if (!rows) return { error: "Those files could not be read." };

  const { data, error } = await supabase.rpc("import_vault_texts", {
    p_workspace_id: await workspaceId(supabase),
    p_texts: rows,
  });
  if (error) return { error: unexpected };

  revalidatePath("/", "layout");
  const added = data as { texts: number; tags: number };
  return { texts: added.texts, tags: added.tags };
}

/** Points imported notes at the sources they came from. */
export async function importSources(batch: unknown): Promise<{ error?: string }> {
  const supabase = await signedInClient();
  const rows = parseSourceRows(batch);
  if (!rows) return { error: "Those sources could not be read." };

  const { error } = await supabase.rpc("import_vault_sources", {
    p_workspace_id: await workspaceId(supabase),
    p_sources: rows,
  });
  if (error) return { error: unexpected };

  revalidatePath("/", "layout");
  return {};
}

const storedColumns = "id, source_path, title, frontmatter, kind, in_inbox, source, sorted_at, created_at, updated_at";
// A note's text can be long, so notes are read with it a few at a time.
const bodiesPerPage = 100;

type StoredRow = {
  id: string;
  source_path: string | null;
  title: string;
  body?: string;
  frontmatter: string | null;
  kind: string | null;
  in_inbox: boolean;
  source: string | null;
  sorted_at: string | null;
  created_at: string;
  updated_at: string;
};

const storedNote = (row: StoredRow): StoredNote => ({
  id: row.id,
  path: row.source_path!,
  title: row.title,
  body: row.body ?? "",
  frontmatter: row.frontmatter,
  kind: isKind(row.kind) ? row.kind : null,
  inInbox: row.in_inbox,
  source: row.source,
  // An import gives both the same time; only a save moves the second.
  edited: row.updated_at !== row.created_at,
  sorted: row.sorted_at !== null,
});

/** Whether the sort went through. */
export type SortResult = { sorted: true } | { error: string };

/**
 * Sorts the notes imported before Hone knew the vault's folders, in one step:
 * all of them or none, then writes down, for each vault note nothing has
 * changed since it came in, which of its lines are the vault's own. The app runs it by itself when a page opens and finds
 * some waiting (decision 0043). Notes sorted already are left as they are, and
 * the database sorts one workspace at a time, so running it again, or from two
 * tabs at once, changes nothing more.
 */
export async function sortImportedNotes(): Promise<SortResult> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);
  const imported = () =>
    supabase.from("notes").select(`${storedColumns}, body`).eq("workspace_id", workspace).not("source_path", "is", null);
  const [waiting, sorted, texts] = await Promise.all([
    everyPage((from, to) => imported().is("sorted_at", null).order("id").range(from, to), bodiesPerPage),
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select(storedColumns)
        .eq("workspace_id", workspace)
        .not("source_path", "is", null)
        .not("sorted_at", "is", null)
        .order("id")
        .range(from, to),
    ),
    textPaths(supabase, workspace),
  ]);
  const { resort } = planResort([...waiting, ...sorted].map(storedNote), texts);

  const { error } = await supabase.rpc("sort_vault_notes", { p_workspace_id: workspace, p_sort: resort });
  if (error) return { error: unexpected };

  // Vault notes whose text has not been read for its source: read now, once, whichever build sorted them. Before
  // the lines below, which tell a closing "Source" section by the source the note has.
  const all = () => supabase.from("notes").select(storedColumns).eq("workspace_id", workspace).not("source_path", "is", null);
  // Read after the sort, which may have taken tag files and templates out of the notes.
  const [unreadSources, vault, textsNow] = await Promise.all([
    everyPage((from, to) => imported().is("source_read_at", null).order("id").range(from, to), bodiesPerPage),
    everyPage((from, to) => all().order("id").range(from, to)),
    textPaths(supabase, workspace),
  ]);
  if (unreadSources.length) {
    const withText = new Map(unreadSources.map((note) => [note.id, note]));
    const sources = readSources(
      vault.map((note) => storedNote(withText.get(note.id) ?? note)),
      textsNow,
      new Set(withText.keys()),
    );
    const read = await supabase.rpc("read_vault_sources", { p_workspace_id: workspace, p_sources: sources });
    if (read.error) return { error: unexpected };
  }

  // Notes still as they came in, with no record of which of their lines are the vault's own: read from the file's text, once.
  const unread = await everyPage(
    (from, to) => supabase.rpc("vault_notes_without_shape", { p_workspace_id: workspace }).range(from, to),
    bodiesPerPage,
  );
  if (unread.length) {
    const shapes = unread.map((note) => [note.id, shapeOf(note.body, note)]);
    const recorded = await supabase.rpc("record_vault_shapes", { p_workspace_id: workspace, p_shapes: shapes });
    if (recorded.error) return { error: unexpected };
  }

  // Nothing is revalidated here: the page that asked reads itself again, and shows nothing until it has.
  return { sorted: true };
}

/** What is here from the vault, shelf by shelf, and the tag files and templates that had to stay notes. Null with no vault. */
export type VaultShelves = { counts: ShelfCounts; inInbox: { id: string; title: string }[] } | null;

export async function getVaultShelves(): Promise<VaultShelves> {
  const supabase = await signedInClient();
  const workspace = await workspaceId(supabase);
  const [notes, texts] = await Promise.all([
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select("id, title, source_path, kind, in_inbox, source_type")
        .eq("workspace_id", workspace)
        .not("source_path", "is", null)
        .order("id")
        .range(from, to),
    ),
    everyPage((from, to) =>
      supabase.from("vault_texts").select("shelf").eq("workspace_id", workspace).order("id").range(from, to),
    ),
  ]);
  if (!notes.length && !texts.length) return null;

  const shelved = notes.map((note) => ({
    path: note.source_path!,
    kind: isKind(note.kind) ? note.kind : null,
    inInbox: note.in_inbox,
    sourceType: isSourceType(note.source_type) ? note.source_type : null,
  }));
  return {
    counts: countShelves(shelved, texts.map(({ shelf }) => ({ shelf: shelf === "tag" ? "tag" : "template" }))),
    inInbox: notes
      .filter((note) => note.in_inbox && ["tag", "template"].includes(shelfOf(note.source_path!)?.name ?? ""))
      .map(({ id, title }) => ({ id, title }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  };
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
      "id, title, body, kind, in_inbox, source, source_page, source_path, sorted_at, frontmatter, created_at, note_tags(tags(name)), note_images(storage_path, created_at)",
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
      sorted: note.sorted_at !== null,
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

/** One page of the vault's tag files and templates, with what an export writes. */
export async function exportTexts(after: string | null): Promise<{ texts: ExportText[]; last: string | null }> {
  const supabase = await signedInClient();
  if (after !== null && !(typeof after === "string" && uuid.test(after))) return { texts: [], last: null };

  let query = supabase
    .from("vault_texts")
    .select("id, source_path, title, body, frontmatter, created_at")
    .eq("workspace_id", await workspaceId(supabase));
  if (after) query = query.gt("id", after);
  const { data, error } = await query.order("id").limit(exportPageSize);
  if (error) throw error;
  return {
    texts: data.map((text) => ({
      id: text.id,
      path: text.source_path,
      title: text.title,
      body: text.body,
      frontmatter: text.frontmatter,
      createdAt: text.created_at,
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
