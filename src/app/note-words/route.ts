import { isUuid } from "@/lib/notes/note-input";
import { getNoteBodies } from "@/lib/pieces/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * The words of one note, to read beside a list. A plain request rather than a
 * server action, so going down a list never waits behind what is being saved.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("note");
  if (!isUuid(id)) return Response.json({ error: "No such note" }, { status: 400 });

  const supabase = await createClient({ eachAlone: true });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return Response.json({ error: "Signed out" }, { status: 401 });

  const words = (await getNoteBodies(supabase, [id.toLowerCase()])).get(id.toLowerCase());
  if (words === undefined) return Response.json({ error: "No such note" }, { status: 404 });
  return Response.json({ words: words.trim() }, { headers: { "Cache-Control": "no-store" } });
}
