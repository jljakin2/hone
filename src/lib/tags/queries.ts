import { everyPage } from "@/lib/supabase/every-page";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** A tag on the Tags page: how many items carry it, and the vault file it came from, if any. */
export type CountedTag = {
  id: string;
  name: string;
  items: number;
  /** Where its tag file sits in an export; null for a tag made in Hone. */
  filePath: string | null;
  /** Whether that file has text of its own, which a merge or a delete never drops. */
  fileHasText: boolean;
};

/** Every tag in the writer's workspace, by name. Row-level security limits it to theirs. */
export async function listCountedTags(supabase: Client): Promise<CountedTag[]> {
  const rows = await everyPage((from, to) => supabase.rpc("tags_with_counts").range(from, to));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    items: row.items,
    filePath: row.file_path,
    fileHasText: row.file_has_text,
  }));
}
