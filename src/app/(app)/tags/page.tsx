import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { Suspense } from "react";

import { ControlsSkeleton } from "@/components/shell/controls-skeleton";
import { BarAction } from "@/components/shell/list-controls";
import { Page } from "@/components/shell/page";
import { RowsSkeleton } from "@/components/shell/row";
import { TagsScreen } from "@/components/tags/tags-screen";

export const metadata: Metadata = { title: "Tags · Hone" };

/** Every tag, in the shell's list: the bar holds the title, the search, the order and New tag. */
export default function TagsPage() {
  return (
    <Suspense
      fallback={
        <Page
          type="list"
          title="Tags"
          list={
            <ControlsSkeleton sort>
              <BarAction label="New tag" icon={<PlusIcon aria-hidden="true" />} disabled />
            </ControlsSkeleton>
          }
        >
          <RowsSkeleton />
        </Page>
      }
    >
      <TagsScreen />
    </Suspense>
  );
}
