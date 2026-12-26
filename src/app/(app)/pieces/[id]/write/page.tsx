import { Suspense } from "react";

import { pieceTitle } from "@/components/pieces/screens";
import { WriteSkeleton, WriteStep } from "@/components/pieces/write-step";

export const generateMetadata = pieceTitle("Write");

export default function WritePage({ params }: PageProps<"/pieces/[id]/write">) {
  return (
    // A page: the claim and the essay's prose, in one reading column. The step draws the column, to make room beside its outline.
    <>
      {/* The heading is in the placeholder too, so it shows at once, and not on the page that says the piece is not found. */}
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">Write</h1>
            <WriteSkeleton />
          </>
        }
      >
        <h1 className="sr-only">Write</h1>
        <WriteStep params={params} />
      </Suspense>
    </>
  );
}
