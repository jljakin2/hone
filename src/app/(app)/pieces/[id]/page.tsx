import type { Metadata } from "next";
import { Suspense } from "react";

import { IdeasSkeleton, IdeasStep } from "@/components/pieces/screens";

export const metadata: Metadata = { title: "Ideas · Hone" };

export default function IdeasPage({ params }: PageProps<"/pieces/[id]">) {
  return (
    <Suspense fallback={<IdeasSkeleton />}>
      <h1 className="sr-only">Ideas</h1>
      <IdeasStep params={params} />
    </Suspense>
  );
}
