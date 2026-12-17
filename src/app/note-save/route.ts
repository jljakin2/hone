import { someoneElseSignedIn } from "@/lib/kept-store";
import { isNoteFields, saveNoteFields } from "@/lib/notes/note-save";
import { signedInAs } from "@/lib/supabase/signed-in";

// Sending the same request again would not change the answer.
const unreadable = "These words could not be kept from this page. Copy them out and reload.";

/**
 * Saves a filed note as it is typed. A plain request rather than a server
 * action: the page runs server actions one at a time, and moving to another
 * page must not wait behind a save. It can also be sent as the page closes.
 */
export async function POST(request: Request) {
  // Only this site's own pages save notes.
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== new URL(request.url).host) {
    return Response.json({ error: unreadable, refused: true }, { status: 403 });
  }

  const sent: unknown = await request.json().catch(() => null);
  if (
    !sent ||
    typeof sent !== "object" ||
    !("writer" in sent) ||
    !("id" in sent) ||
    !("fields" in sent) ||
    typeof sent.writer !== "string" ||
    typeof sent.id !== "string" ||
    !isNoteFields(sent.fields)
  ) {
    return Response.json({ error: unreadable, refused: true }, { status: 400 });
  }

  const supabase = await signedInAs(sent.writer);
  if (!supabase) {
    return Response.json({ error: someoneElseSignedIn, refused: true });
  }
  return Response.json(await saveNoteFields(supabase, sent.id, sent.fields));
}
