import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "./database.types";
import { supabaseEnv } from "./env";

/**
 * For the browser, with the session the app's cookies hold and the
 * publishable key only. Used to put an image in Storage straight from the
 * page; row-level security decides where it may go. It is made once per page,
 * so the first caller's `fetch` is the one it keeps.
 */
export function createClient(options: { fetch?: typeof fetch } = {}) {
  const { url, key } = supabaseEnv();
  return createBrowserClient<Database>(url, key, options.fetch ? { global: { fetch: options.fetch } } : undefined);
}
