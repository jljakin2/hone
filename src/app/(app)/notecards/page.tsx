import type { Metadata } from "next";
import { Suspense } from "react";

import { NewPrimitive } from "@/components/library/new-primitive";
import { PrimitivesControls, PrimitivesCount, PrimitivesList, PrimitivesViews } from "@/components/library/screens";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";

export const metadata: Metadata = { title: "Primitives · Hone" };

export default function NotecardsPage({ searchParams }: PageProps<"/notecards">) {
  return (
    // The bar and its title are there on first paint; the count, the controls and the rows stream in.
    <Page
      type="list"
      title="Primitives"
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
            <ControlsSkeleton filters={["Kind", "Tag"]} sort views>
              <NewPrimitive />
            </ControlsSkeleton>
          }
        >
          <PrimitivesControls searchParams={searchParams} />
        </Suspense>
      }
    >
      <Suspense fallback={<RowsSkeleton />}>
        <PrimitivesList searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
