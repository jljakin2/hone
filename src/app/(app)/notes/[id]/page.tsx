import type { Metadata } from "next";
import { Suspense } from "react";

import {
  BackToPiece,
  NoteScreen,
  NoteSkeleton,
} from "@/components/notes/screens";

export const metadata: Metadata = { title: "Note · Hone" };

export default function NotePage({
  params,
  searchParams,
}: PageProps<"/notes/[id]">) {
  return (
    <>
      <Suspense>
        <BackToPiece searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={<NoteSkeleton />}>
        <NoteScreen params={params} />
      </Suspense>
    </>
  );
}
