import type { Metadata } from "next";

import { Logo } from "@/components/brand/logo";
import { Unreachable } from "@/components/saving/unreachable";

export const metadata: Metadata = { title: "Hone" };

/**
 * Shown in a page's place, at its own address, when sign-in could not be
 * checked because the service did not answer (lib/supabase/proxy.ts).
 */
export default function UnreachablePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-step-5 p-step-5">
      <Logo variant="mark" className="h-6" />
      <Unreachable />
    </main>
  );
}
