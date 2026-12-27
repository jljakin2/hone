import type { Metadata } from "next";
import { Suspense } from "react";

import { LeftCount, LeftUnlinkedList } from "@/components/library/not-linked";
import { Crumb } from "@/components/shell/crumb";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";
import { leftUnlinked, notLinked } from "@/lib/notes/note-input";

export const metadata: Metadata = { title: `${leftUnlinked.label} · Hone` };

export default function LeftUnlinkedPage() {
  return (
    <Page
      type="list"
      title={
        <Crumb href={notLinked.href} title={leftUnlinked.label}>
          {notLinked.label}
        </Crumb>
      }
      count={
        <Suspense>
          <LeftCount />
        </Suspense>
      }
    >
      <Suspense fallback={<RowsSkeleton />}>
        <LeftUnlinkedList />
      </Suspense>
    </Page>
  );
}
