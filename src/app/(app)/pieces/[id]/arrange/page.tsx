import { Suspense } from "react";

import { ArrangeSkeleton, ArrangeStep } from "@/components/pieces/arrange-step";
import { pieceTitle } from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Arrange");

export default function ArrangePage({ params }: PageProps<"/pieces/[id]/arrange">) {
  return (
    <>
      <h1 className="sr-only">Arrange</h1>
      <Suspense fallback={<ArrangeSkeleton />}>
        <ArrangeStep params={params} />
      </Suspense>
    </>
  );
}
