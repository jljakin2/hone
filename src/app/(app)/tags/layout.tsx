import { Suspense } from "react";

import { TagsSkeleton } from "@/components/app-frame/route-skeletons";
import { TagsFrame } from "@/components/tags/tags-frame";
import { TagsScreen } from "@/components/tags/tags-screen";

/** Every tag in one column, and beside it what the one picked is on. The list stays as it is while the pane changes. */
export default function TagsLayout({ children }: LayoutProps<"/tags">) {
  return (
    <TagsFrame>
      <Suspense fallback={<TagsSkeleton />}>
        <TagsScreen>{children}</TagsScreen>
      </Suspense>
    </TagsFrame>
  );
}
