import type { Metadata } from "next";
import { Suspense } from "react";

import { TagScreen, TagSkeleton } from "@/components/library/screens";

export const metadata: Metadata = { title: "Tag · Hone" };

export default function TagPage({ params, searchParams }: PageProps<"/tags/[id]">) {
  return (
    <Suspense fallback={<TagSkeleton />}>
      <TagScreen params={params} searchParams={searchParams} />
    </Suspense>
  );
}
