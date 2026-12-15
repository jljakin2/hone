import type { Metadata } from "next";
import { Suspense } from "react";

import { GatherSkeleton, GatherStep } from "@/components/pieces/screens";

export const metadata: Metadata = { title: "Gather · Hone" };

export default function GatherPage({ params, searchParams }: PageProps<"/pieces/[id]/gather">) {
  return (
    // Three columns on a wide screen, so the frame and the piece widen.
    <div data-page="wide">
      <h1 className="sr-only">Gather</h1>
      <Suspense fallback={<GatherSkeleton />}>
        <GatherStep params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
