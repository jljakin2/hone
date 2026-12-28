import type { Metadata } from "next";
import { Suspense } from "react";

import { Pile } from "@/components/inbox/pile";
import { InboxPile } from "@/components/inbox/screens";
import { TableSkeleton } from "@/components/shell/data-table";

export const metadata: Metadata = { title: "Inbox · Hone" };

export default function InboxPage() {
  return (
    // The bar, its action and the list are there on first paint; the rows stream in.
    <Pile>
      <Suspense fallback={<TableSkeleton />}>
        <InboxPile />
      </Suspense>
    </Pile>
  );
}
