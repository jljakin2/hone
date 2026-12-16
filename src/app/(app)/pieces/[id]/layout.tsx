import { Suspense } from "react";

import { PieceHeader, PieceHeaderSkeleton } from "@/components/pieces/screens";

/** Every step of a piece sits under the step bar and the claim, which stay in one place on all four. */
export default function PieceLayout({ children, params }: LayoutProps<"/pieces/[id]">) {
  return (
    <div className="flex w-full flex-col gap-8">
      <Suspense fallback={<PieceHeaderSkeleton />}>
        <PieceHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}
