import type { Metadata } from "next";
import { Suspense } from "react";

import { TagsSkeleton } from "@/components/app-frame/route-skeletons";
import { TagsScreen } from "@/components/tags/tags-screen";

export const metadata: Metadata = { title: "Tags · Hone" };

/** Every tag, in the shell's list: the bar holds the title, the search, the order and New tag. */
export default function TagsPage() {
  return (
    <Suspense fallback={<TagsSkeleton />}>
      <TagsScreen />
    </Suspense>
  );
}
