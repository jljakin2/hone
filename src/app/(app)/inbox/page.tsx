import type { Metadata } from "next";
import { Suspense } from "react";

import { Pile } from "@/components/inbox/pile";
import { InboxPile, PileSkeleton } from "@/components/inbox/screens";

export const metadata: Metadata = { title: "Inbox · Hone" };

export default function InboxPage() {
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-balance">Inbox</h1>
      {/* The empty space is there on first paint; the pile streams in under it. */}
      <Pile>
        <Suspense fallback={<PileSkeleton />}>
          <InboxPile />
        </Suspense>
      </Pile>
    </>
  );
}
