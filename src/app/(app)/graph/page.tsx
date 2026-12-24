import type { Metadata } from "next";
import { Suspense } from "react";

import { MapSkeleton } from "@/components/graph/graph";
import { GraphScreen } from "@/components/graph/screens";

export const metadata: Metadata = { title: "Graph · Hone" };

export default function GraphPage() {
  return (
    <>
      <h1 className="sr-only">Graph</h1>
      <Suspense fallback={<MapSkeleton />}>
        <GraphScreen />
      </Suspense>
    </>
  );
}
