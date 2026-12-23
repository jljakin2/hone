import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Sources } from "@/components/notes/screens";

export const metadata: Metadata = { title: "Sources · Hone" };

export default function SourcesPage({ searchParams }: PageProps<"/sources">) {
  return (
    <>
      <h1 className="text-xl font-semibold tracking-tight text-balance">Sources</h1>
      <Suspense fallback={<ListSkeleton />}>
        <Sources searchParams={searchParams} />
      </Suspense>
    </>
  );
}
