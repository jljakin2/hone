import type { Metadata } from "next";
import { Suspense } from "react";

import { ArrangeSkeleton, ArrangeStep } from "@/components/pieces/arrange-step";

export const metadata: Metadata = { title: "Arrange · Hone" };

export default function ArrangePage({ params }: PageProps<"/pieces/[id]/arrange">) {
  return (
    // A whiteboard with the tray and the order beside it, so the frame and the piece widen.
    <div data-page="wide">
      <h1 className="sr-only">Arrange</h1>
      <Suspense fallback={<ArrangeSkeleton />}>
        <ArrangeStep params={params} />
      </Suspense>
    </div>
  );
}
