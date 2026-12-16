import { Suspense } from "react";

import { GatherSkeleton, GatherStep, pieceTitle } from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Gather");

export default function GatherPage({ params, searchParams }: PageProps<"/pieces/[id]/gather">) {
  return (
    <>
      <h1 className="sr-only">Gather</h1>
      <Suspense fallback={<GatherSkeleton />}>
        <GatherStep params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
