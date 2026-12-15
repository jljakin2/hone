import type { Metadata } from "next";
import { Suspense } from "react";

import { WriteSkeleton, WriteStep } from "@/components/pieces/write-step";

export const metadata: Metadata = { title: "Write · Hone" };

export default function WritePage({ params }: PageProps<"/pieces/[id]/write">) {
  return (
    // The points, the page and the card beside it, so the frame and the piece widen.
    <div data-page="wide">
      <h1 className="sr-only">Write</h1>
      <Suspense fallback={<WriteSkeleton />}>
        <WriteStep params={params} />
      </Suspense>
    </div>
  );
}
