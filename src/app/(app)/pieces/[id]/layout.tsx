import { Suspense } from "react";

import { PieceHeader, PieceHeaderSkeleton } from "@/components/pieces/screens";

/** Every step of a piece sits under the step bar and the claim. */
export default function PieceLayout({ children, params }: LayoutProps<"/pieces/[id]">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 lg:has-data-[page=wide]:max-w-none">
      <Suspense fallback={<PieceHeaderSkeleton />}>
        <PieceHeader params={params} />
      </Suspense>
      {children}
    </div>
  );
}
