import { Suspense } from "react";

import { PieceCrumb, PieceHeader, PieceHeaderSkeleton } from "@/components/pieces/screens";
import { Crumb } from "@/components/shell/crumb";
import { PageBar, PageBody } from "@/components/shell/page";

/** Every step of a piece sits under the one bar, then the step bar and the claim, which stay in one place on all four. */
export default function PieceLayout({ children, params }: LayoutProps<"/pieces/[id]">) {
  return (
    <>
      <PageBar
        type="wide"
        heading={false}
        title={
          <Suspense fallback={<Crumb href="/essays">Atomic Essays</Crumb>}>
            <PieceCrumb params={params} />
          </Suspense>
        }
      />
      <PageBody type="wide">
        <div className="flex w-full flex-col gap-8">
          <Suspense fallback={<PieceHeaderSkeleton />}>
            <PieceHeader params={params} />
          </Suspense>
          {children}
        </div>
      </PageBody>
    </>
  );
}
