import { Suspense } from "react";

import { ArrangeSkeleton, ArrangeStep } from "@/components/pieces/arrange-step";
import { pieceTitle } from "@/components/pieces/screens";
import { PageBody, underDock } from "@/components/shell/page";

export const generateMetadata = pieceTitle("Arrange");

export default function ArrangePage({ params }: PageProps<"/pieces/[id]/arrange">) {
  return (
    // A canvas: the board runs to every edge under the bar.
    <PageBody type="canvas" className={underDock}>
      {/* The heading is in the placeholder too, so it shows at once, and not on the page that says the piece is not found. */}
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">Arrange</h1>
            <ArrangeSkeleton />
          </>
        }
      >
        <h1 className="sr-only">Arrange</h1>
        <ArrangeStep params={params} />
      </Suspense>
    </PageBody>
  );
}
