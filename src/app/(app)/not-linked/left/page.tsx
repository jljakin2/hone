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
      title={leftUnlinked.label} icon="not linked"
      views={
        <span className="text-ui">
          <Crumb href={notLinked.href}>{notLinked.label}</Crumb>
        </span>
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
