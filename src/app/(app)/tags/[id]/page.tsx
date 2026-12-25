import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { TagScreen } from "@/components/tags/tag-screen";

export const metadata: Metadata = { title: "Tag · Hone" };

export default function TagPage({ params, searchParams }: PageProps<"/tags/[id]">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <TagScreen params={params} searchParams={searchParams} />
    </Suspense>
  );
}
