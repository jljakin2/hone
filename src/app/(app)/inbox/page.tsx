import type { Metadata } from "next";
import { Suspense } from "react";

import { Pile } from "@/components/inbox/pile";
import { InboxPile } from "@/components/inbox/screens";
import { RowsSkeleton } from "@/components/shell/row";

export const metadata: Metadata = { title: "Inbox · Hone" };

export default function InboxPage() {
  return (
    // The bar, its action and the list are there on first paint; the rows stream in.
    <Pile>
      <Suspense fallback={<RowsSkeleton />}>
        <InboxPile />
      </Suspense>
    </Pile>
  );
}
