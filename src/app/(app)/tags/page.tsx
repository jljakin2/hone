import type { Metadata } from "next";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { Page } from "@/components/shell/page";
import { TagsScreen } from "@/components/tags/tags-screen";

export const metadata: Metadata = { title: "Tags · Hone" };

/** The tags take the room there is: their list runs in as many columns as fit. */
export default function TagsPage() {
  return (
    <Page type="wide" className="md:max-w-none" heading={false} title="Tags">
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
    </Page>
  );
}
