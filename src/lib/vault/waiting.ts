import type { Client } from "@/lib/supabase/signed-in";

/**
 * Whether any note brought in from a vault has not been sorted by its folder
 * yet. Row-level security limits it to the signed-in person's workspace.
 */
export async function hasNotesToSort(supabase: Client): Promise<boolean> {
  const { data, error } = await supabase.from("notes").select("id").not("source_path", "is", null).is("sorted_at", null).limit(1);
  if (error) throw error;
  return data.length > 0;
}
