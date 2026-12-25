import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ListSkeleton } from "@/components/notes/list-skeleton";
import { TagScreen } from "@/components/notes/screens";

export const metadata: Metadata = { title: "Tag · Hone" };

export default function TagPage({ params, searchParams }: PageProps<"/tags/[id]">) {
  return (
    <>
      {/* The way back to every tag, where a tag is renamed, merged or deleted. */}
      <nav aria-label="Breadcrumb" className="-mb-4 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/tags" className="rounded-sm outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          Tags
        </Link>
        <ChevronRightIcon aria-hidden="true" className="size-3.5" />
      </nav>
      <Suspense fallback={<ListSkeleton />}>
        <TagScreen params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}
