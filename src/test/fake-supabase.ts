import type { createClient } from "@/lib/supabase/server";

// A stand-in for the Supabase client in unit tests. Every query builder call is
// recorded, and awaiting a query on a table gives the next result queued for it.

export type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type Result = { data?: unknown; error?: unknown; count?: number | null };
export type Call = { table: string; method: string; args: unknown[] };

export function fakeSupabase(
  results: Record<string, Result | Result[]> = {},
  claims: Record<string, unknown> | null = { sub: "user-1", email: "you@example.com" },
) {
  const calls: Call[] = [];
  const queues = new Map(
    Object.entries(results).map(([table, result]) => [table, Array.isArray(result) ? [...result] : [result]]),
  );

  function next(table: string): Result {
    const queue = queues.get(table) ?? [];
    return (queue.length > 1 ? queue.shift() : queue[0]) ?? {};
  }

  function query(table: string): unknown {
    const builder: object = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") {
            const result = { data: null, error: null, ...next(table) };
            return (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
          }
          return (...args: unknown[]) => {
            calls.push({ table, method: String(prop), args });
            return builder;
          };
        },
      },
    );
    return builder;
  }

  const client = {
    auth: { getClaims: async () => ({ data: claims ? { claims } : null }) },
    from: (table: string) => query(table),
    // A function's results are queued under its name, like a table's.
    rpc: (fn: string, args: unknown) => {
      calls.push({ table: fn, method: "rpc", args: [args] });
      return query(fn);
    },
    // A bucket's results are queued under "storage:<bucket>".
    storage: { from: (bucket: string) => query(`storage:${bucket}`) },
  };

  return {
    // The fake covers only what the code under test calls.
    client: client as unknown as SupabaseServerClient,
    calls,
    callsTo: (table: string, method?: string) =>
      calls.filter((call) => call.table === table && (!method || call.method === method)),
  };
}
