import type { Metadata } from "next";
import { Suspense } from "react";

import { NoteScreen, NoteSkeleton } from "@/components/notes/screens";

export const metadata: Metadata = { title: "Note · Hone" };

export default function NotePage({ params }: PageProps<"/notes/[id]">) {
  return (
    <Suspense fallback={<NoteSkeleton />}>
      <NoteScreen params={params} />
    </Suspense>
  );
}
