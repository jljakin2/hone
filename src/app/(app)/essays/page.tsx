import type { Metadata } from "next";
import { Suspense } from "react";

import { StartEssay } from "@/components/pieces/essays-view";
import { Pieces } from "@/components/pieces/screens";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";

export const metadata: Metadata = { title: "Atomic Essays · Hone" };

export default function EssaysPage() {
  return (
    <Suspense
      fallback={
        // The bar as it will be, with its one action, while the essays are read.
        <Page
          type="list"
          title="Atomic Essays"
          list={
            <ControlsSkeleton views>
              <StartEssay />
            </ControlsSkeleton>
          }
        >
          <RowsSkeleton heading />
        </Page>
      }
    >
      <Pieces />
    </Suspense>
  );
}
