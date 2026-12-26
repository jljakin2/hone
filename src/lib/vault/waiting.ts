import type { Client } from "@/lib/supabase/signed-in";

/**
 * Whether any note brought in from a vault still waits for the step that runs
 * when a page opens: one not sorted by its folder yet, one whose text has not
 * been read for its source, or one still as it came in whose own lines (its
 * day, its tags, its source) have not been written down. Row-level security limits it to the signed-in person's
 * workspace.
 */
export async function hasNotesToSort(supabase: Client): Promise<boolean> {
  const imported = () => supabase.from("notes").select("id").not("source_path", "is", null);
  const [unsorted, unread, sourceUnread] = await Promise.all([
    imported().is("sorted_at", null).limit(1),
    supabase.rpc("vault_notes_without_shape").select("id").limit(1),
    imported().is("source_read_at", null).limit(1),
  ]);
  if (unsorted.error) throw unsorted.error;
  if (unread.error) throw unread.error;
  if (sourceUnread.error) throw sourceUnread.error;
  return unsorted.data.length + unread.data.length + sourceUnread.data.length > 0;
}
