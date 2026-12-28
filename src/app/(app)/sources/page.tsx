import type { Metadata } from "next";
import { Suspense } from "react";

import { ImportSources, SourcesControls, SourcesCount, SourcesList } from "@/components/library/screens";
import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { Page } from "@/components/shell/page";
import { TableSkeleton } from "@/components/shell/data-table";

export const metadata: Metadata = { title: "Sources · Hone" };

export default function SourcesPage({ searchParams }: PageProps<"/sources">) {
  return (
    <Page
      type="list"
      title="Sources" icon="source"
      count={
        <Suspense>
          <SourcesCount searchParams={searchParams} />
        </Suspense>
      }
      list={
        <Suspense
          fallback={
            <ControlsSkeleton display>
              <ImportSources />
            </ControlsSkeleton>
          }
        >
          <SourcesControls searchParams={searchParams} />
        </Suspense>
      }
    >
      <Suspense fallback={<TableSkeleton heading />}>
        <SourcesList searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
