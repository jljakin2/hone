import { Suspense } from "react";

import {
  GatherSkeleton,
  GatherStep,
  pieceTitle,
} from "@/components/pieces/screens";
import { PageBody } from "@/components/shell/page";

export const generateMetadata = pieceTitle("Gather");

export default function GatherPage({ params, searchParams }: PageProps<"/pieces/[id]/gather">) {
  return (
    // A list: the essay's ideas, then what is gathered for them.
    <PageBody type="list" className="gap-step-4">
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
    </PageBody>
  );
}
