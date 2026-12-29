import type { Metadata } from "next";
import { Suspense } from "react";

import { NewPrimitive } from "@/components/library/new-primitive";
import { PrimitivesControls, PrimitivesCount, PrimitivesList, PrimitivesViews } from "@/components/library/screens";
import { CardsFrame } from "@/components/shell/cards-frame";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { Page } from "@/components/shell/page";
import { TableSkeleton } from "@/components/shell/data-table";

export const metadata: Metadata = { title: "Primitives · Hone" };

export default function NotecardsPage({ searchParams }: PageProps<"/notecards">) {
  return (
    // The bar and its title are there on first paint; the count, the controls and the rows stream in.
    <CardsFrame list="primitives">
      <Page
        type="list"
        title="Primitives" icon="primitive"
        count={
          <Suspense>
            <PrimitivesCount searchParams={searchParams} />
          </Suspense>
        }
        views={
          <Suspense>
            <PrimitivesViews searchParams={searchParams} />
          </Suspense>
        }
        list={
          <Suspense
            fallback={
              <ControlsSkeleton display>
                <NewPrimitive />
              </ControlsSkeleton>
            }
          >
            <PrimitivesControls searchParams={searchParams} />
          </Suspense>
        }
      >
        <Suspense fallback={<TableSkeleton heading />}>
          <PrimitivesList searchParams={searchParams} />
        </Suspense>
      </Page>
    </CardsFrame>
  );
}
