import type { Client } from "@/lib/supabase/signed-in";

/**
 * Whether any note brought in from a vault still waits for the step that runs
 * when a page opens: one not sorted by its folder yet, or one still as it
 * came in whose own lines (its day, its tags, its source) have not been
 * written down. Row-level security limits it to the signed-in person's
 * workspace.
 */
export async function hasNotesToSort(supabase: Client): Promise<boolean> {
  const [unsorted, unread] = await Promise.all([
    supabase.from("notes").select("id").not("source_path", "is", null).is("sorted_at", null).limit(1),
    supabase.rpc("vault_notes_without_shape").select("id").limit(1),
  ]);
  if (unsorted.error) throw unsorted.error;
  if (unread.error) throw unread.error;
  return unsorted.data.length + unread.data.length > 0;
}
