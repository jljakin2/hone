import { urlsIn } from "@/lib/links/preview-text";
import type { Client } from "@/lib/supabase/signed-in";
import { shelfOf } from "@/lib/vault/shelf";

import type { LinkPreview, ShownImage } from "./capture-actions";
import { imageBucket, imageLimits } from "./images";

/** One capture in the inbox: the writer's words, their images and the links' previews. */
export type PileCard = {
  id: string;
  /** Empty until the writer gives one, which in the inbox they rarely do. */
  title: string;
  body: string;
  createdAt: string;
  images: ShownImage[];
  previews: LinkPreview[];
  /** The working folder it sat in, for a capture from a vault's inbox. */
  group?: string;
  /** Its path in the vault, which its images are found from. */
  sourcePath?: string | null;
};

/** The working folder inside a vault's inbox that a note came from. */
function groupOf(sourcePath: string | null): string | undefined {
  const shelf = sourcePath === null ? null : shelfOf(sourcePath);
  return shelf?.name === "inbox" ? (shelf.group ?? undefined) : undefined;
}

type Row = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  source_path: string | null;
  note_images: { id: string; storage_path: string; width: number; height: number; created_at: string }[];
};

/** The inbox, newest first. Row-level security keeps it to the writer's workspace. */
export async function listPile(supabase: Client, only?: { id: string }): Promise<PileCard[]> {
  let query = supabase
    .from("notes")
    .select("id, title, body, created_at, source_path, note_images(id, storage_path, width, height, created_at)")
    .eq("in_inbox", true)
    .order("created_at", { ascending: false });
  if (only) query = query.eq("id", only.id);
  const { data, error } = await query.overrideTypes<Row[], { merge: false }>();
  if (error) throw error;

  const urls = [...new Set(data.flatMap((row) => urlsIn(row.body)))];
  const previews = new Map<string, LinkPreview>();
  if (urls.length) {
    const found = await supabase.from("link_previews").select("url, title, site_name").in("url", urls);
    if (found.error) throw found.error;
    for (const row of found.data) previews.set(row.url, { url: row.url, title: row.title, siteName: row.site_name });
  }

  const paths = data.flatMap((row) => row.note_images.map((image) => image.storage_path));
  const signed = new Map<string, string>();
  if (paths.length) {
    const result = await supabase.storage.from(imageBucket).createSignedUrls(paths, imageLimits.signedSeconds);
    for (const item of result.data ?? []) if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
  }

  return data.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    group: groupOf(row.source_path),
    sourcePath: row.source_path,
    images: [...row.note_images]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((image) => ({
        id: image.id,
        path: image.storage_path,
        url: signed.get(image.storage_path) ?? null,
        width: image.width,
        height: image.height,
      })),
    previews: urlsIn(row.body).flatMap((url) => previews.get(url) ?? []),
  }));
}
