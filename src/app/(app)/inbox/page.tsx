import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { QuickCapture } from "@/components/notes/quick-capture";
import { InboxNotes } from "@/components/notes/screens";

export const metadata: Metadata = { title: "Inbox · Hone" };

export default function InboxPage() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Inbox</h1>
        <p className="text-sm text-muted-foreground text-pretty">
          For what you catch on the way. Give a note a kind when you file it.
        </p>
      </div>
      <QuickCapture />
      <Suspense fallback={<ListSkeleton />}>
        <InboxNotes />
      </Suspense>
    </>
  );
}
