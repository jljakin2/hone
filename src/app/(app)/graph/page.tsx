import type { Metadata } from "next";
import { Suspense } from "react";

import { MapSkeleton } from "@/components/graph/graph";
import { GraphScreen } from "@/components/graph/screens";
import { Page, underDock } from "@/components/shell/page";

export const metadata: Metadata = { title: "Graph · Hone" };

export default function GraphPage() {
  return (
    <Page type="canvas" title="Graph" icon="graph" className={underDock}>
      <Suspense fallback={<MapSkeleton />}>
        <GraphScreen />
      </Suspense>
    </Page>
  );
}
