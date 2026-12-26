import { readFindIndex } from "@/lib/search/find-index";
import { createClient } from "@/lib/supabase/server";

/**
 * Everything the command menu can find, read once when the app opens and
 * again each time the menu does, so no key typed in it waits on the server.
 * Row-level security limits it to the signed-in writer's workspace; signed
 * out, it is empty.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return Response.json({ error: "Signed out" }, { status: 401 });
  return Response.json(await readFindIndex(supabase), { headers: { "Cache-Control": "private, no-store" } });
}
