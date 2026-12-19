import { localAddress } from "../src/shell";

/** The Supabase address, refused unless it is the throwaway one `supabase start` runs on this machine. */
export function localSupabaseUrl(url: string | undefined): string {
  if (!localAddress(url)) {
    throw new Error(
      `The desktop test runs only against a throwaway Supabase at http://127.0.0.1. NEXT_PUBLIC_SUPABASE_URL is ${url || "not set"}. See docs/checks.md.`,
    );
  }
  return url as string;
}
