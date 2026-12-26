import { createClient } from "@/lib/supabase/server";

/**
 * Signing out, as a plain request rather than a server action: the page runs
 * server actions one at a time, and signing out must not wait behind a save
 * held up on a slow connection.
 */
export async function POST() {
  const supabase = await createClient();
  // Not signed out if Supabase did not answer: the page says so, and the writer stays signed in.
  const { error } = await supabase.auth.signOut().catch(() => ({ error: true }));
  return new Response(null, { status: error ? 503 : 204 });
}
