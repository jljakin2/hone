import { Suspense } from "react";

import { EssayPage } from "@/components/pieces/essay-page";
import {
  GatherSkeleton,
  GatherStep,
  pieceTitle,
} from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Gather");

export default function GatherPage({ params, searchParams }: PageProps<"/pieces/[id]/gather">) {
  return (
    // The essay's ideas, then what is gathered for them, in the column its other steps have.
    <EssayPage className="gap-step-4">
          {/* The heading is in the placeholder too, so it shows at once, and not on the page that says the piece is not found. */}
          <Suspense
            fallback={
              <>
                <h1 className="sr-only">Gather</h1>
                <GatherSkeleton />
              </>
            }
          >
            <h1 className="sr-only">Gather</h1>
            <GatherStep params={params} searchParams={searchParams} />
          </Suspense>
    </EssayPage>
  );
}
