import type { Metadata } from "next";
import { Suspense } from "react";

import { EssaysSkeleton } from "@/components/app-frame/route-skeletons";
import { Pieces } from "@/components/pieces/screens";

export const metadata: Metadata = { title: "Atomic Essays · Hone" };

export default function EssaysPage() {
  return (
    // The bar as it will be, with its one action, while the essays are read.
    <Suspense fallback={<EssaysSkeleton />}>
      <Pieces />
    </Suspense>
  );
}
