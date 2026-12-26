import type { Metadata } from "next";

import { Unreachable } from "@/components/saving/unreachable";

export const metadata: Metadata = { title: "Hone" };

/**
 * Shown in a page's place, at its own address, when sign-in could not be
 * checked because the service did not answer (lib/supabase/proxy.ts).
 */
export default function UnreachablePage() {
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Unreachable />
    </main>
  );
}
