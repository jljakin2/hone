import type { Metadata } from "next";
import { Suspense } from "react";

import { NotLinkedCount, NotLinkedList } from "@/components/library/not-linked";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";
import { notLinked } from "@/lib/notes/note-input";

export const metadata: Metadata = { title: `${notLinked.label} · Hone` };

export default function NotLinkedPage() {
  return (
    <Page
      type="list"
      title={notLinked.label}
      count={
        <Suspense>
          <NotLinkedCount />
        </Suspense>
      }
    >
      <Suspense fallback={<RowsSkeleton />}>
        <NotLinkedList />
      </Suspense>
    </Page>
  );
}
