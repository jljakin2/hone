"use server";

import { revalidatePath } from "next/cache";

import { changedSomewhereElse, type SaveResult, someoneElseSignedIn } from "@/lib/kept-store";
import { previewLimits, readPreview } from "@/lib/links/preview";
import { urlsIn } from "@/lib/links/preview-text";
import { signedInAs, signedInClient, workspaceId } from "@/lib/supabase/signed-in";
import { changedElsewhere, isBases, tokenOf } from "@/lib/token";

import { imageBucket, imageLimits, isImagePathOf, isImageType } from "./images";
import { isKind } from "./kinds";
import { firstLine } from "./label";
import { bodyMax, isUuid, titleMax } from "./note-input";

// The inbox has no save step (decision 0015). The page saves a capture as the
// writer types, and these are what it calls.

const unexpected = "That didn't save. Try again.";

/** Each action that keeps something names the writer it is for; it is refused, for good, for anyone else. */
const someoneElse = { error: someoneElseSignedIn, refused: true } as const;

function refreshCount() {
  revalidatePath("/", "layout");
}

function pastTime(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const time = Date.parse(raw);
  return Number.isFinite(time) && time <= Date.now() ? new Date(time).toISOString() : undefined;
}

/**
 * Keeps what the writer has typed into a capture. The page names a new capture
 * itself, so the first save puts it in the pile and later ones change it.
 * `createdAt` puts back a capture the writer removed and then brought back.
 * `bases` are the marks of the server's copies this device has seen: if the
 * stored words are none of them, they changed somewhere else, and the save is
 * refused as a conflict with the stored copy; the device keeps its own aside.
 */
export async function saveCapture(
  writer: string,
  id: string,
  body: string,
  createdAt?: string,
  bases?: string[],
): Promise<SaveResult<{ body: string; createdAt: string }>> {
  if (!isUuid(id) || typeof body !== "string" || !isBases(bases)) return { error: unexpected };
  // Trying again would not change this one, so the page stops and says why.
  // Counted in characters, as Postgres counts them.
  if ([...body].length > bodyMax) return { error: "Too long to keep as one capture. Split it.", refused: true };

  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  const update = () =>
    supabase
      .from("notes")
      .update({ body, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("in_inbox", true)
      .select("id");

  const token = tokenOf(body);
  // Words that carry what this device has seen are checked against the stored copy first.
  if (bases) {
    const stored = await supabase.from("notes").select("body, created_at").eq("id", id).eq("in_inbox", true).maybeSingle();
    if (stored.error) return { error: unexpected };
    if (stored.data && changedElsewhere(tokenOf(stored.data.body), token, bases)) {
      return {
        error: changedSomewhereElse,
        refused: true,
        conflict: true,
        current: { body: stored.data.body, createdAt: stored.data.created_at },
      };
    }
  }

  // The workspace is looked up alongside, so a new capture's first save takes
  // two trips to the database rather than three.
  const [updated, workspace] = await Promise.all([update(), workspaceId(supabase).catch(() => null)]);
  if (updated.error) return { error: unexpected };
  if (updated.data.length) return { token };
  if (!workspace) return { error: unexpected };

  const created_at = pastTime(createdAt);
  const inserted = await supabase.from("notes").insert({
    id,
    workspace_id: workspace,
    title: "",
    body,
    in_inbox: true,
    ...(created_at ? { created_at } : {}),
  });
  if (inserted.error?.code === "23505") {
    // Another save made it a moment ago.
    const again = await update();
    return again.error || !again.data.length ? { error: unexpected } : { token };
  }
  if (inserted.error) return { error: unexpected };
  refreshCount();
  return { token };
}

/**
 * Makes sure a capture is there for an image to go in, when a reload cut the
 * page off before its words were saved: an empty one if it is missing, and
 * one already there left as it is.
 */
export async function holdCapture(
  writer: string,
  id: string,
  createdAt?: string,
): Promise<{ error?: string; refused?: true }> {
  if (!isUuid(id)) return { error: unexpected };
  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  const created_at = pastTime(createdAt);
  const inserted = await supabase.from("notes").insert({
    id,
    workspace_id: await workspaceId(supabase),
    title: "",
    body: "",
    in_inbox: true,
    ...(created_at ? { created_at } : {}),
  });
  if (inserted.error?.code === "23505") return {};
  if (inserted.error) return { error: unexpected };
  refreshCount();
  return {};
}

/** Takes a capture whose words were emptied out of the pile, unless it still holds words, an image or a title. */
export async function removeCapture(id: string): Promise<{ error?: string }> {
  if (!isUuid(id)) return { error: unexpected };
  const supabase = await signedInClient();

  const images = await supabase.from("note_images").select("id").eq("note_id", id).limit(1);
  if (images.error) return { error: unexpected };
  if (images.data.length) return {};

  const { error } = await supabase
    .from("notes")
    .delete()
    .eq("id", id)
    .eq("in_inbox", true)
    .eq("title", "")
    .eq("body", "")
    .select("id");
  if (error) return { error: unexpected };
  refreshCount();
  return {};
}

export type FileResult = { error?: string; needsTitle?: boolean; filed?: true };

/**
 * Files a capture to Notes in one step: the kind picked, and the title the
 * writer gave, or the one it already had, or else their own first line. Hone
 * writes no title.
 */
export async function fileCapture(id: string, kind: string, rawTitle: string): Promise<FileResult> {
  if (!isUuid(id) || !isKind(kind) || typeof rawTitle !== "string") return { error: unexpected };
  const supabase = await signedInClient();

  const note = await supabase.from("notes").select("title, body").eq("id", id).eq("in_inbox", true).maybeSingle();
  if (note.error || !note.data) return { error: unexpected };

  const title = rawTitle.trim() || note.data.title.trim() || firstLine(note.data.body);
  if (!title) return { error: "Give it a title.", needsTitle: true };
  if (title.length > titleMax) return { error: `Keep the title under ${titleMax} characters.` };

  const { data, error } = await supabase
    .from("notes")
    .update({ title, kind, in_inbox: false, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("in_inbox", true)
    .select("id");
  if (error || !data.length) return { error: unexpected };
  refreshCount();
  return { filed: true };
}

export type ShownImage = { id: string; path: string; url: string | null; width: number; height: number };

/** An image as it is recorded: enough to record it again. */
export type Upload = { path: string; type: string; bytes: number; width: number; height: number };

const wholeSize = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max;

/** Records an image the page has put in the note's folder, and signs it to be shown. */
export async function recordImage(
  writer: string,
  noteId: string,
  upload: Upload,
): Promise<{ error?: string; refused?: true; image?: ShownImage }> {
  const { path, type, bytes, width, height } = upload;
  if (
    !isUuid(noteId) ||
    typeof path !== "string" ||
    !isImageType(type) ||
    !wholeSize(bytes, imageLimits.bytes) ||
    !wholeSize(width, 20_000) ||
    !wholeSize(height, 20_000)
  ) {
    return { error: "Hone keeps JPEG, PNG, WebP, GIF and AVIF images up to 10 MB." };
  }

  const supabase = await signedInAs(writer);
  if (!supabase) return someoneElse;
  const note = await supabase.from("notes").select("workspace_id").eq("id", noteId).maybeSingle();
  if (note.error || !note.data) return { error: unexpected };
  const workspace = note.data.workspace_id;
  if (!isImagePathOf(path, workspace, noteId)) return { error: unexpected };

  const row = await supabase
    .from("note_images")
    .insert({
      workspace_id: workspace,
      note_id: noteId,
      storage_path: path,
      content_type: type,
      byte_size: bytes,
      width,
      height,
    })
    .select("id")
    .single();
  // Recorded already, by the upload a reload cut off before it heard back.
  const recorded =
    row.error?.code === "23505"
      ? await supabase.from("note_images").select("id").eq("storage_path", path).eq("note_id", noteId).single()
      : row;
  if (recorded.error) return { error: unexpected };

  const signed = await supabase.storage.from(imageBucket).createSignedUrl(path, imageLimits.signedSeconds);
  refreshCount();
  return { image: { id: recorded.data.id, path, url: signed.data?.signedUrl ?? null, width, height } };
}

/** Deletes an image's record, and hands it back so an undo can record it again. Its file stays until `dropImage`. */
export async function removeImage(id: string): Promise<{ error?: string; removed?: Upload }> {
  if (!isUuid(id)) return { error: unexpected };
  const supabase = await signedInClient();

  const image = await supabase
    .from("note_images")
    .delete()
    .eq("id", id)
    .select("storage_path, content_type, byte_size, width, height")
    .maybeSingle();
  if (image.error || !image.data) return { error: unexpected };
  refreshCount();
  const { storage_path: path, content_type: type, byte_size: bytes, width, height } = image.data;
  return { removed: { path, type, bytes, width, height } };
}

/** Deletes the file of an image whose undo has run out, and only if nothing records it any more. */
export async function dropImage(path: string): Promise<void> {
  if (typeof path !== "string") return;
  const supabase = await signedInClient();
  const image = await supabase.from("note_images").select("id").eq("storage_path", path).limit(1);
  if (image.error || image.data.length) return;
  await supabase.storage.from(imageBucket).remove([path]);
}

/** A fresh address for an image whose signed one has run out. */
export async function signImage(path: string): Promise<{ url: string | null }> {
  if (typeof path !== "string") return { url: null };
  const supabase = await signedInClient();
  const image = await supabase.from("note_images").select("id").eq("storage_path", path).maybeSingle();
  if (image.error || !image.data) return { url: null };
  const signed = await supabase.storage.from(imageBucket).createSignedUrl(path, imageLimits.signedSeconds);
  return { url: signed.data?.signedUrl ?? null };
}

export type LinkPreview = { url: string; title: string | null; siteName: string | null };

/**
 * The title and site of each link in a capture, read once per workspace. The
 * page calls this after a save, so a slow page never holds up the writing.
 */
export async function previewLinks(noteId: string): Promise<{ previews: LinkPreview[] }> {
  if (!isUuid(noteId)) return { previews: [] };
  const supabase = await signedInClient();

  const note = await supabase.from("notes").select("workspace_id, body").eq("id", noteId).maybeSingle();
  if (note.error || !note.data) return { previews: [] };
  const workspace = note.data.workspace_id;
  const urls = urlsIn(note.data.body).slice(0, previewLimits.perNote);
  if (!urls.length) return { previews: [] };

  const known = await supabase
    .from("link_previews")
    .select("url, title, site_name")
    .eq("workspace_id", workspace)
    .in("url", urls);
  if (known.error) return { previews: [] };
  const found = new Map<string, LinkPreview>(
    known.data.map((row) => [row.url, { url: row.url, title: row.title, siteName: row.site_name }]),
  );

  const missing = urls.filter((url) => !found.has(url));
  if (missing.length) {
    const read = await Promise.all(missing.map(async (url) => ({ url, preview: await readPreview(url) })));
    const rows = read.map(({ url, preview }) => ({
      workspace_id: workspace,
      url,
      title: preview?.title ?? null,
      site_name: preview?.siteName ?? null,
    }));
    await supabase.from("link_previews").upsert(rows, { onConflict: "workspace_id,url", ignoreDuplicates: true });
    for (const row of rows) found.set(row.url, { url: row.url, title: row.title, siteName: row.site_name });
  }
  return { previews: urls.flatMap((url) => found.get(url) ?? []) };
}
