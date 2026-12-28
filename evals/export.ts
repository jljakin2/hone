import { createClient } from "@supabase/supabase-js";

import { isUuid } from "@/lib/notes/note-input";
import type { Database } from "@/lib/supabase/database.types";
import { everyPage } from "@/lib/supabase/every-page";

import type { Vault } from "./lib/vault";

/**
 * Reads one workspace's notes, and what the writer has settled between them,
 * from the database named in the environment. It only reads. It uses the
 * server's own key, which is never printed, and what it reads is the writer's:
 * the caller writes it under evals/private and nowhere else.
 */
export async function exportVault(workspace: string): Promise<Vault> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set. See .env.example.");
  if (!isUuid(workspace)) throw new Error("--workspace takes a workspace's id.");
  const supabase = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const [notes, links, dismissals, leftUnlinked] = await Promise.all([
    everyPage((from, to) =>
      supabase
        .from("notes")
        .select("id, title, body, source, source_path, scaffold, kind, in_inbox, source_id, created_at, updated_at, arrived_at")
        .eq("workspace_id", workspace)
        .order("id")
        .range(from, to),
    ),
    everyPage((from, to) =>
      supabase.from("note_links").select("note_a, note_b").eq("workspace_id", workspace).order("note_a").order("note_b").range(from, to),
    ),
    everyPage((from, to) =>
      supabase
        .from("link_dismissals")
        .select("note_id, dismissed_id")
        .eq("workspace_id", workspace)
        .order("note_id")
        .order("dismissed_id")
        .range(from, to),
    ),
    everyPage((from, to) =>
      supabase.from("notes_left_unlinked").select("note_id").eq("workspace_id", workspace).order("note_id").range(from, to),
    ),
  ]);
  if (!notes.length) throw new Error("That workspace has no notes.");
  return { notes, links, dismissals, leftUnlinked: leftUnlinked.map((one) => one.note_id) };
}
