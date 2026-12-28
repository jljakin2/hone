import { canReachModel } from "@/lib/notes/link-model";
import { isUuid } from "@/lib/notes/note-input";
import { withSharedFacts } from "@/lib/notes/shared-facts";
import { findSuggestedLinks } from "@/lib/notes/suggested-links";
import { createClient } from "@/lib/supabase/server";

/**
 * Notes of the writer's own that one might link to. A plain request rather
 * than a server action: the page runs server actions one at a time, and
 * nothing else the writer does may wait behind a model.
 */
export async function POST(request: Request) {
  // Only this site's own pages ask: an ask can cost money.
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== new URL(request.url).host) {
    return Response.json({ error: "Not from this page" }, { status: 403 });
  }
  const sent: unknown = await request.json().catch(() => null);
  if (!sent || typeof sent !== "object" || !("note" in sent) || typeof sent.note !== "string" || !isUuid(sent.note)) {
    return Response.json({ error: "No such note" }, { status: 400 });
  }

  const supabase = await createClient({ eachAlone: true });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return Response.json({ error: "Signed out" }, { status: 401 });

  const noteId = sent.note.toLowerCase();
  const found = await findSuggestedLinks(supabase, noteId, {
    ask: "ask" in sent && sent.ask === "now" ? "now" : "kept",
    reachable: canReachModel(request.headers),
  });
  if (!found) return Response.json({ error: "Not found" }, { status: 503 });
  return Response.json({ ...found, notes: await withSharedFacts(supabase, noteId, found.notes) });
}
