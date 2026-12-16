import { Suspense } from "react";

import { WriteSkeleton, WriteStep } from "@/components/pieces/write-step";
import { pieceTitle } from "@/components/pieces/screens";

export const generateMetadata = pieceTitle("Write");

export default function WritePage({ params }: PageProps<"/pieces/[id]/write">) {
  return (
    <>
      <h1 className="sr-only">Write</h1>
      <Suspense fallback={<WriteSkeleton />}>
        <WriteStep params={params} />
      </Suspense>
    </>
  );
}
