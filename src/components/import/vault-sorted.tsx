import { createClient } from "@/lib/supabase/server";
import { hasNotesToSort } from "@/lib/vault/waiting";

import { SortOnArrival } from "./sort-on-arrival";

/**
 * Every page sits behind this (decision 0043). A vault brought in before Hone
 * read its folders is sorted the first time any page opens, with nothing to
 * press: the page waits for the sort and then shows what it left. With
 * nothing waiting, which is nearly always, it is the page and nothing else.
 */
export async function VaultSorted({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  // The check is an extra: if it fails the page still opens, and the next one checks again.
  const waiting = await hasNotesToSort(supabase).catch(() => false);
  return waiting ? <SortOnArrival>{children}</SortOnArrival> : children;
}
