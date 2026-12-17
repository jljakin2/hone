import { Suspense } from "react";

import { WriteSkeleton, WriteStep } from "@/components/pieces/write-step";
import { pieceTitle } from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Write");

export default function WritePage({ params }: PageProps<"/pieces/[id]/write">) {
  return (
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
