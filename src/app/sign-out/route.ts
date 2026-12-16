import { createClient } from "@/lib/supabase/server";

/**
 * Signing out, as a plain request rather than a server action: the page runs
 * server actions one at a time, and signing out must not wait behind a save
 * held up on a slow connection.
 */
export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return new Response(null, { status: 204 });
}
