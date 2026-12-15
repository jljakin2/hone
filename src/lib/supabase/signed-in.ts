import { redirect } from "next/navigation";

import { createClient } from "./server";

export type Client = Awaited<ReturnType<typeof createClient>>;

// Server actions can be called by anyone with a POST, so each one checks for
// a session. Row-level security decides which rows the person can touch.
export async function signedInClient() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/sign-in");
  return supabase;
}

/** The signed-in person's workspace. Each person has one until workspaces are shared. */
export async function workspaceId(supabase: Client) {
  const { data, error } = await supabase.from("workspaces").select("id").limit(1).single();
  if (error) throw error;
  return data.id;
}
