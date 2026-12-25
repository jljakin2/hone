import type { Metadata } from "next";
import { Suspense } from "react";

import { MapSkeleton } from "@/components/graph/graph";
import { GraphScreen } from "@/components/graph/screens";
import { Page } from "@/components/shell/page";

export const metadata: Metadata = { title: "Graph · Hone" };

export default function GraphPage() {
  return (
    <Page type="canvas" title="Graph">
      <Suspense fallback={<MapSkeleton />}>
        <GraphScreen />
      </Suspense>
    </Page>
  );
}
