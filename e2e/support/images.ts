import { adminClient } from "./accounts";

// Image files live in Storage, which deleting a workspace does not reach. Every
// test that makes one removes it through these, and the run fails if any are
// left behind (see global-setup.ts).

export const imageBucket = "note-images";

// A valid 1×1 PNG, the smallest image the bucket will take.
export function onePixelPng(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
}

const page = { limit: 1000 };

/** Every file path in the bucket under these folders, read past row-level security. */
export async function imageFilesUnder(folders: string[]): Promise<string[]> {
  const bucket = adminClient().storage.from(imageBucket);
  const files: string[] = [];
  const walk = async (folder: string) => {
    const { data, error } = await bucket.list(folder, page);
    if (error) throw error;
    for (const entry of data) {
      const path = `${folder}/${entry.name}`;
      // A folder is listed with no id.
      if (entry.id) files.push(path);
      else await walk(path);
    }
  };
  for (const folder of folders) await walk(folder);
  return files.sort();
}

export async function removeImageFiles(workspaceIds: string[]) {
  const files = await imageFilesUnder(workspaceIds);
  if (!files.length) return;
  const { error } = await adminClient().storage.from(imageBucket).remove(files);
  if (error) throw error;
}

/**
 * Files whose workspace no longer exists: left behind by a test that deleted
 * its account without removing them. Removed, and returned so the run can fail.
 */
export async function removeOrphanImageFiles(): Promise<string[]> {
  const admin = adminClient();
  const { data, error } = await admin.storage.from(imageBucket).list("", page);
  if (error) throw error;
  const folders = data.filter((entry) => !entry.id).map((entry) => entry.name);
  if (!folders.length) return [];
  const live = await admin.from("workspaces").select("id").in("id", folders);
  if (live.error) throw live.error;
  const kept = new Set(live.data.map((row) => row.id));
  const orphans = await imageFilesUnder(folders.filter((folder) => !kept.has(folder)));
  if (orphans.length) {
    const removed = await admin.storage.from(imageBucket).remove(orphans);
    if (removed.error) throw removed.error;
  }
  return orphans;
}
