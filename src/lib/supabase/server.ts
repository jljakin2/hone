import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies, headers } from "next/headers";
import { cache } from "react";

import type { Database } from "./database.types";
import { supabaseEnv } from "./env";
import { type Deadline, timedFetch } from "./timed-fetch";

// One per page being drawn: React keeps it for the length of the request.
const pageDeadline = cache((): Deadline => ({ at: 0 }));

/**
 * For Server Components, Server Actions and Route Handlers. One per request.
 * `eachAlone` is for a route that waits on something else between its reads,
 * so they are not all held to one deadline.
 */
export async function createClient({ eachAlone = false } = {}) {
  const cookieStore = await cookies();
  // Supabase reads the clock while loading the session. This keeps that read
  // at request time when a page is prerendered.
  await io();
  const { url, key } = supabaseEnv();
  // A server action may read after long work of its own, so its reads are each timed alone.
  const drawing = !eachAlone && !(await headers()).has("next-action");

  return createServerClient<Database>(url, key, {
    // No request waits for ever: a page that cannot load says so.
    global: { fetch: timedFetch(drawing ? pageDeadline() : undefined) },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components cannot set cookies. The proxy refreshes the
          // session on every request, so this is safe to ignore.
        }
      },
    },
  });
}
