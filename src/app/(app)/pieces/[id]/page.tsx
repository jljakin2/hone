import { Suspense } from "react";

import { IdeasSkeleton, IdeasStep, pieceTitle } from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Ideas");

export default function IdeasPage({ params }: PageProps<"/pieces/[id]">) {
  return (
    // One column, for the claim's first guess and the loose ideas.
    <div className="flex w-full max-w-2xl flex-col">
      {/* The heading is in the placeholder too, so it shows at once, and not on the page that says the piece is not found. */}
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">Ideas</h1>
            <IdeasSkeleton />
          </>
        }
      >
        <h1 className="sr-only">Ideas</h1>
        <IdeasStep params={params} />
      </Suspense>
    </div>
  );
}
