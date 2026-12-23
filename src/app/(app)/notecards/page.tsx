import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Notecards } from "@/components/notes/screens";

export const metadata: Metadata = { title: "Primitives · Hone" };

export default function NotecardsPage({ searchParams }: PageProps<"/notecards">) {
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-balance">Primitives</h1>
      <Suspense fallback={<ListSkeleton />}>
        <Notecards searchParams={searchParams} />
      </Suspense>
    </>
  );
}
