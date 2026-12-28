import type { Client } from "@/lib/supabase/signed-in";

/** A tag of the same name, in any case, is the same tag. */
async function findTag(supabase: Client, workspace: string, name: string) {
  const { data, error } = await supabase
    .from("tags")
    .select("id, name")
    .eq("workspace_id", workspace)
    // ilike reads % and _ as wildcards. PostgREST also reads * as %, and has
    // no escape for it, so the exact name is checked below.
    .ilike("name", name.replace(/[\\%_]/g, "\\$&"));
  if (error) return { error };
  return { tag: data.find((tag) => tag.name.toLowerCase() === name.toLowerCase()) };
}

/** The tag of this name in a workspace, made if there is none. */
export async function tagNamed(supabase: Client, workspace: string, name: string) {
  const found = await findTag(supabase, workspace, name);
  if (found.error || found.tag) return found.tag;
  const created = await supabase.from("tags").insert({ workspace_id: workspace, name }).select("id, name").single();
  if (!created.error) return created.data;
  // 23505: the same name was made a moment ago, perhaps in another tab.
  return created.error.code === "23505" ? (await findTag(supabase, workspace, name)).tag : undefined;
}
