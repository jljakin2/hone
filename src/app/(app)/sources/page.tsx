import type { Metadata } from "next";
import { Suspense } from "react";

import { ImportSources, SourcesControls, SourcesCount, SourcesList } from "@/components/library/screens";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";

export const metadata: Metadata = { title: "Sources · Hone" };

export default function SourcesPage({ searchParams }: PageProps<"/sources">) {
  return (
    <Page
      type="list"
      title="Sources"
      count={
        <Suspense>
          <SourcesCount searchParams={searchParams} />
        </Suspense>
      }
      list={
        <Suspense
          fallback={
            <ControlsSkeleton filters={["Type"]} sort>
              <ImportSources />
            </ControlsSkeleton>
          }
        >
          <SourcesControls searchParams={searchParams} />
        </Suspense>
      }
    >
      <Suspense fallback={<RowsSkeleton />}>
        <SourcesList searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
