import { TagsManager } from "@/components/tags/tags-manager";
import { createClient } from "@/lib/supabase/server";
import { listCountedTags } from "@/lib/tags/queries";

/** The Tags page's data: every tag with how many items carry it. The page wraps it in Suspense. */
export async function TagsScreen() {
  return <TagsManager tags={await listCountedTags(await createClient())} />;
}
