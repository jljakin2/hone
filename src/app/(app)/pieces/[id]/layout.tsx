import { Suspense } from "react";

import {
  EssayActionsSkeleton,
  EssaySteps,
} from "@/components/pieces/essay-bar";
import {
  PieceActions,
  PieceCrumb,
  PieceSteps,
} from "@/components/pieces/screens";
import { PieceDetails, PieceDetailsPlace } from "@/components/pieces/piece-details";
import { EssayToasts } from "@/components/pieces/essay-toasts";
import { Crumb } from "@/components/shell/crumb";
import { PageBar } from "@/components/shell/page";

/**
 * Every step of an essay sits under the one bar: the essay's title, the four
 * steps as its views, the step's one action and the menu for the rest. Nothing
 * else is pinned; each step is a page of its own type under it.
 */
export default function PieceLayout({
  children,
  params,
}: LayoutProps<"/pieces/[id]">) {
  return (
    <>
      <PageBar
        type="list"
        heading={false}
        // One bar for four pages of different types: it runs full width on each, so nothing in it moves between steps.
        spread
        title={
          <Suspense fallback={<Crumb href="/essays">Atomic Essays</Crumb>}>
            <PieceCrumb params={params} />
          </Suspense>
        }
        views={
          <Suspense fallback={<EssaySteps />}>
            <PieceSteps params={params} />
          </Suspense>
        }
      >
        <Suspense fallback={<EssayActionsSkeleton />}>
          <PieceActions params={params} />
        </Suspense>
      </PageBar>
      {children}
      <Suspense fallback={<PieceDetailsPlace />}>
        <PieceDetails params={params} />
      </Suspense>
      <EssayToasts />
    </>
  );
}
