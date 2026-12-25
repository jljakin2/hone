import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { TagsScreen } from "@/components/tags/tags-screen";

export const metadata: Metadata = { title: "Tags · Hone" };

export default function TagsPage() {
  return (
    <Suspense
      fallback={
        <>
          <h1 className="text-xl font-semibold tracking-tight text-balance">Tags</h1>
          <ListSkeleton />
        </>
      }
    >
      <TagsScreen />
    </Suspense>
  );
}
