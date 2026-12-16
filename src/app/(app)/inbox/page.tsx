import type { Metadata } from "next";
import { Suspense } from "react";

import { InboxTableSkeleton } from "@/components/inbox/inbox-table";
import { Pile } from "@/components/inbox/pile";
import { InboxPile } from "@/components/inbox/screens";

export const metadata: Metadata = { title: "Inbox · Hone" };

export default function InboxPage() {
  return (
    // The heading, Add and the table are there on first paint; the rows stream in.
    <Pile>
      <Suspense fallback={<InboxTableSkeleton />}>
        <InboxPile />
      </Suspense>
    </Pile>
  );
}
